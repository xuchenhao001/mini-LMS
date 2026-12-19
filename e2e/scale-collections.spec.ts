import { expect, test, type Page } from "@playwright/test";

/**
 * Scale guardrails for the workspace collection redesign. These run only
 * after `pnpm db:seed-scale` has been applied on top of a fresh `db:reset`.
 * Normal CI keeps the small deterministic seed; the full database job runs
 * this file after seeding the scale fixture.
 */
const RUN_SCALE = process.env.RUN_SCALE_E2E === "1";
const PASSWORD = "contour-demo-123";

async function signInAs(page: Page, email: string, expectedPath: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(`**${expectedPath}`);
}

test.describe("workspace collections at scale", () => {
  test.skip(!RUN_SCALE, "Requires `pnpm db:seed-scale` and RUN_SCALE_E2E=1.");
  // The scale suite mutates the fixture (approve/decline leave), so run it once
  // per database reset rather than repeating for every browser project.
  test.beforeEach(({}, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop-1440",
      "Runs once against the scale fixture on desktop; responsive guards live in workspace-layout.spec.ts.",
    );
  });

  test("people directory pages 606 people 25 at a time and finds one by search", async ({
    page,
  }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");
    await page.goto("/admin/people");
    await expect(
      page.getByRole("heading", { name: "People & roles", exact: true }),
    ).toBeVisible();

    // Staff is the default scope, so students are found through search.
    await expect(page.getByRole("link", { name: /Staff\s*19/ })).toBeVisible();
    await page.getByLabel("Search people").fill("Scale Student 584");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(
      page.getByRole("heading", { name: "No people match your search" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Search all people" }).click();
    await expect(page).toHaveURL(/q=Scale(?:\+|%20)Student(?:\+|%20)584/);
    await expect(
      page.getByRole("link", { name: "Manage Scale Student 584" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Manage Scale Student 584" }).click();
    await expect(
      page.getByRole("heading", { name: "Scale Student 584", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Roles & access" })).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page).not.toHaveURL(/person=/);
    await expect(
      page.getByRole("heading", { name: "Scale Student 584", exact: true }),
    ).toHaveCount(0);

    await page.goto("/admin/people?scope=all");
    await expect(page.locator("main ul.divide-y > li")).toHaveCount(25);
    await expect(page.getByText(/Showing 1–25 of 606 people/)).toBeVisible();
    await page.getByRole("link", { name: /Next/ }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.locator("main ul.divide-y > li")).toHaveCount(25);
  });

  test("leave queue previews cover impact before approving and paginates history", async ({
    page,
  }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");
    await page.goto("/admin/leave");

    await expect(page.getByRole("link", { name: /Pending\s*12/ })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Pending requests", exact: true }),
    ).toBeVisible();

    const firstRequest = page.locator("main article").first();
    await firstRequest.getByRole("button", { name: "Review & approve" }).click();
    const approveDialog = page.getByRole("alertdialog");
    await expect(approveDialog).toBeVisible();
    const approveButton = approveDialog.getByRole("button", {
      name: /Approve/,
    });
    // The confirm stays disabled until the affected-session preview resolves.
    await expect(approveButton).toBeEnabled({ timeout: 10_000 });
    await approveButton.click();
    await expect(approveDialog).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole("link", { name: /Pending\s*11/ })).toBeVisible();

    await page
      .locator("main article")
      .first()
      .getByRole("button", { name: "Decline" })
      .click();
    const declineDialog = page.getByRole("dialog");
    await expect(
      declineDialog.getByRole("heading", { name: /Decline leave for/ }),
    ).toBeVisible();
    await declineDialog.getByLabel("Reason for declining").fill("Clash with exams");
    await declineDialog.getByRole("button", { name: "Decline leave" }).click();
    await expect(declineDialog).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole("link", { name: /Pending\s*10/ })).toBeVisible();

    await page.getByRole("link", { name: /History/ }).click();
    await expect(
      page.getByRole("heading", { name: "Leave history", exact: true }),
    ).toBeVisible();
    await expect(page.locator("main tbody tr")).toHaveCount(25);
    await expect(page.getByText(/Showing 1–25 of \d+ leave requests/)).toBeVisible();
  });

  test("all consultations handles 900+ rows with server date, status and search filters", async ({
    page,
  }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");
    await page.goto("/admin");

    await expect(page.getByRole("link", { name: "Today", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.getByRole("link", { name: "All time", exact: true }).click();
    await expect(page).toHaveURL(/range=all/);
    await expect(page.getByText(/9\d\d consultations/).first()).toBeVisible();
    await expect(page.locator("main ul.divide-y > li")).toHaveCount(25);

    await page
      .locator('section[aria-labelledby="register-summary-heading"] a[href*="status=completed"]')
      .click();
    await expect(page).toHaveURL(/status=completed/);

    await page.getByLabel("Search").fill("Scale Student 584");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/q=Scale/);
    const rows = page.locator("main ul.divide-y > li");
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeLessThanOrEqual(25);
    await expect(page.getByText(/matching “Scale Student 584”/)).toBeVisible();

    await rows.first().getByRole("link").click();
    await expect(page.getByText("Consultation record")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Brief" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
    await page.getByRole("button", { name: "Close" }).last().click();
    await expect(page.getByText("Consultation record")).toHaveCount(0);
  });

  test("notifications count unread beyond the first page and cover candidates load on demand", async ({
    page,
  }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");
    await page.goto("/notifications");

    const counts = page.getByText(/\d+ unread · \d+ notifications in total/);
    await expect(counts).toBeVisible();
    const countText = (await counts.textContent()) ?? "";
    const match = /(\d+) unread · (\d+) notifications in total/.exec(countText);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThan(100);
    expect(Number(match![2])).toBeGreaterThanOrEqual(180);
    // The first page is all read; the old page derived this from loaded rows.
    await expect(page.getByRole("button", { name: "Mark all read" })).toBeEnabled();

    await page.getByRole("link", { name: /Older notifications/ }).click();
    await expect(page).toHaveURL(/before=/);
    await expect(page.getByRole("link", { name: "Newer" })).toBeVisible();

    let candidateRequests = 0;
    page.on("request", (request) => {
      if (request.url().includes("/api/admin/cover/candidates")) {
        candidateRequests += 1;
      }
    });
    await page.goto("/admin/cover");
    await expect(
      page.getByRole("heading", { name: "Cover queue", exact: true }),
    ).toBeVisible();
    await expect(page.locator("main article")).toHaveCount(25);
    expect(candidateRequests).toBe(0);

    await page
      .locator("main article")
      .first()
      .getByRole("button", { name: "Assign cover" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Eligible replacement tutor")).toBeVisible({
      timeout: 15_000,
    });
    expect(candidateRequests).toBe(1);
    await dialog.getByRole("button", { name: "Cancel" }).click();
  });
});
