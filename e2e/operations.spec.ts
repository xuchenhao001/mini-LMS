import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "contour-demo-123";

async function signInAs(page: Page, email: string, expectedPath: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(`**${expectedPath}`);
}

async function openNavAndClick(page: Page, name: string) {
  const link = page.getByRole("link", { name });
  if ((await link.count()) === 0 || !(await link.first().isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  }
  await page.getByRole("link", { name }).first().click();
}

test.describe("role-scoped workspaces", () => {
  test("tutor lands on their own schedule and can open availability and leave", async ({
    page,
  }) => {
    await signInAs(page, "priya.nair@contour.example", "/tutor/schedule");

    await expect(page.getByRole("heading", { name: "My schedule" })).toBeVisible();
    await expect(page.getByText("All times shown in Australia/Melbourne.")).toBeVisible();
    await expect(page.getByRole("link", { name: "All consultations" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "People & roles" })).toHaveCount(0);

    await page.getByRole("link", { name: "Availability" }).first().click();
    await expect(
      page.getByRole("heading", { name: "Weekly availability" }),
    ).toBeVisible();
    await expect(page.getByText("Monday", { exact: true })).toBeVisible();

    await page.goto("/tutor/leave");
    await expect(page.getByRole("heading", { name: "Leave & cover" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Request time off" })).toBeVisible();
  });

  test("coordinator gets operations workspaces without role administration", async ({
    page,
  }) => {
    await signInAs(page, "coordinator@contour.example", "/admin/schedule");

    await expect(page.getByRole("heading", { name: "Team schedule" })).toBeVisible();
    await expect(page.getByLabel("Filter by tutor")).toBeVisible();
    await expect(page.getByRole("link", { name: "People & roles" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);

    await openNavAndClick(page, "Cover queue");
    await expect(page.getByRole("heading", { name: "Cover queue" })).toBeVisible();

    await openNavAndClick(page, "Leave requests");
    await expect(
      page.getByRole("heading", { name: "Leave requests", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Pending" })).toBeVisible();
    await page.getByRole("link", { name: "Record leave" }).click();
    await expect(
      page.getByRole("heading", { name: "Record leave directly" }),
    ).toBeVisible();
    await expect(page.getByLabel("Find a tutor")).toBeVisible();
    await expect(page.getByLabel("Tutor", { exact: true })).toBeVisible();
  });

  test("coordinator records approved leave with a live impact preview", async ({
    page,
  }) => {
    await signInAs(page, "coordinator@contour.example", "/admin/schedule");
    await openNavAndClick(page, "Leave requests");
    await page.getByRole("link", { name: "Record leave" }).click();
    await expect(
      page.getByRole("heading", { name: "Record leave directly" }),
    ).toBeVisible();

    await page.getByLabel("Find a tutor").fill("Sam");
    await page.getByLabel("Tutor", { exact: true }).selectOption({
      label: "Sam Taylor",
    });
    await page.getByRole("button", { name: "Next 7 days" }).click();
    await expect(
      page.getByText(
        /will be flagged for cover immediately|already have cover requests open|No future scheduled sessions fall inside this range/,
      ),
    ).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "Record approved leave" }).click();
    await expect(
      page.getByRole("heading", { name: "Record leave directly" }),
    ).toHaveCount(0, { timeout: 10_000 });

    await page.getByRole("link", { name: /Upcoming/ }).click();
    await expect(
      page.getByRole("heading", { name: "Upcoming approved leave" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Sam Taylor", exact: true }).first(),
    ).toBeVisible();
  });

  test("admin grants and revokes a role from the people sheet", async ({ page }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");
    await openNavAndClick(page, "People & roles");
    await page.getByRole("link", { name: /^Students/ }).click();
    await expect(page).toHaveURL(/scope=students/);
    await page.getByLabel("Search people").fill("Leo Williams");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/q=Leo(?:\+|%20)Williams/);
    await page.getByRole("link", { name: "Manage Leo Williams" }).click();
    const sheet = page.getByRole("dialog");
    await expect(
      sheet.getByRole("heading", { name: "Leo Williams", exact: true }),
    ).toBeVisible();

    await sheet.getByLabel("Add role").selectOption("coordinator");
    await sheet.getByRole("button", { name: "Grant role" }).click();
    const grantDialog = page.getByRole("alertdialog");
    await expect(
      grantDialog.getByText("Grant Coordinator to Leo Williams?"),
    ).toBeVisible();
    await grantDialog.getByRole("button", { name: "Grant Coordinator" }).click();
    const coordinatorRow = sheet.locator("li").filter({ hasText: "Coordinator" });
    await expect(coordinatorRow).toBeVisible({ timeout: 10_000 });

    await coordinatorRow.getByRole("button", { name: "Remove" }).click();
    const revokeDialog = page.getByRole("alertdialog");
    await expect(
      revokeDialog.getByText("Remove Coordinator from Leo Williams?"),
    ).toBeVisible();
    await revokeDialog
      .getByRole("button", { name: "Remove Coordinator" })
      .click();
    await expect(coordinatorRow).toHaveCount(0, { timeout: 10_000 });
    await sheet.getByRole("button", { name: "Close" }).click();
  });

  test("admin can manage people, scheduling settings and audit", async ({ page }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");

    await openNavAndClick(page, "People & roles");
    await expect(page.getByRole("heading", { name: "People & roles" })).toBeVisible();
    await expect(page.getByText("Priya Nair").first()).toBeVisible();
    await page.getByRole("link", { name: "Manage Priya Nair" }).click();
    await expect(page.getByRole("heading", { name: "Priya Nair" })).toBeVisible();
    await expect(page.getByText("Roles & access")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Tutor status" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText("Remove Tutor from Priya Nair?")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("heading", { name: "Priya Nair" })).toHaveCount(0);

    await openNavAndClick(page, "Settings");
    await expect(page.getByRole("heading", { name: "Scheduling settings" })).toBeVisible();
    await expect(page.getByLabel("Organisation time zone")).toBeVisible();

    await openNavAndClick(page, "Audit log");
    await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();

    await openNavAndClick(page, "All consultations");
    await expect(page.getByRole("heading", { name: "All consultations" })).toBeVisible();
    await page.getByRole("link", { name: "All time", exact: true }).click();
    await expect(page).toHaveURL(/range=all/);
    await page
      .locator('section[aria-labelledby="register-summary-heading"] a[href*="status=completed"]')
      .click();
    await expect(page).toHaveURL(/status=completed/);
    await page.getByRole("link", { name: /^View consultation for / }).first().click();
    await expect(page.getByText("Consultation record")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
    await page.getByRole("button", { name: "Close" }).last().click();
    await expect(page.getByText("Consultation record")).toHaveCount(0);

    await openNavAndClick(page, "Notifications");
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  });
});
