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

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
}

test.describe("consultation feedback", () => {
  test("student can answer whether the consultation solved their problem and revisit it", async ({
    page,
  }) => {
    await signInAs(page, "mia.chen@example.com", "/dashboard");
    await expect(
      page.getByRole("heading", { name: "Your consultations" }),
    ).toBeVisible();

    const prompt = page.getByRole("heading", {
      name: "How did your consultation go?",
    });
    if ((await prompt.count()) > 0 && (await prompt.first().isVisible())) {
      const giveFeedback = page.getByRole("link", { name: "Give feedback" }).first();
      await giveFeedback.click();

      await expect(
        page.getByRole("heading", {
          name: "Did this consultation solve your problem?",
        }),
      ).toBeVisible();
      await expect(page.getByText(/Your tutor sees grouped trends only/i)).toBeVisible();

      await page.getByRole("radio", { name: /^Not yet/ }).check();
      await page.getByText("Ran out of time", { exact: true }).click();
      await page
        .getByRole("checkbox", { name: /like an admin to help me/i })
        .check();
      await page
        .getByLabel("Anything else you want to add?")
        .fill("E2E feedback: we ran out of time before the last topic.");
      await expectNoHorizontalOverflow(page);

      await page.getByRole("button", { name: "Send feedback" }).click();
      await expect(
        page.getByRole("heading", { name: "Thanks — your feedback is saved." }),
      ).toBeVisible();
      await expect(
        page.getByText(/An admin will reply to mia.chen@example.com/i),
      ).toBeVisible();

      await page.getByRole("button", { name: "Back to dashboard" }).click();
      await page.waitForURL("**/dashboard");
      await expect(
        page.getByRole("heading", { name: "Your consultations" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "How did your consultation go?" }),
      ).toHaveCount(0);
      await expect(page.getByText("You said:").first()).toBeVisible();
    }

    const englishCard = page.locator("article", {
      hasText: "reviewing my argument analysis essay",
    });
    await expect(englishCard).toBeVisible();
    await englishCard
      .getByRole("link", { name: /View or edit feedback|View your feedback/ })
      .click();
    await expect(page.getByRole("heading", { name: "Your feedback" })).toBeVisible();
    await expect(
      page.getByText("E2E feedback: we ran out of time before the last topic."),
    ).toBeVisible();
    await expect(page.getByText("Ran out of time").first()).toBeVisible();
    await expect(page.locator('input[type="radio"][value="not_solved"]')).toBeChecked();
  });

  test("admin sees the overview, tutor table and response browser without overflow", async ({
    page,
  }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");
    await openNavAndClick(page, "Student feedback");
    await page.waitForURL("**/admin/feedback");

    await expect(
      page.getByRole("heading", { name: "Student feedback", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByText("Solved", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "How students answered" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "By tutor" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Priya Nair" }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Export( summary)? CSV/i }).first(),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.getByRole("link", { name: "Not yet", exact: true }).click();
    await expect(page).toHaveURL(/view=not_solved/);
    await expect(page.getByRole("heading", { name: "Responses" })).toBeVisible();

    const openResponse = page
      .getByRole("link", { name: /Open case|View response/ })
      .first();
    if ((await openResponse.count()) > 0) {
      await openResponse.click();
      await expect(
        page.getByRole("heading", { name: /Follow-up case|Feedback response/ }),
      ).toBeVisible();
      await expect(page.getByText("Student comment")).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });

  test("coordinator works the triage queue without seeing analytics or full briefs", async ({
    page,
  }) => {
    await signInAs(page, "coordinator@contour.example", "/admin/schedule");
    await openNavAndClick(page, "Student feedback");
    await page.waitForURL("**/admin/feedback");

    await expect(page.getByRole("heading", { name: "Responses" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Export/i })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Help requested" })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const openCase = page.getByRole("link", { name: "Open case" }).first();
    if ((await openCase.count()) > 0) {
      await openCase.click();
      await expect(
        page.getByRole("heading", { name: "Follow-up case", level: 1 }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Internal notes" }),
      ).toBeVisible();
      await expect(page.getByText("Full briefs aren’t shown to this role.")).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });

  test("tutor sees grouped feedback only and small periods stay suppressed", async ({
    page,
  }) => {
    await signInAs(page, "priya.nair@contour.example", "/tutor/schedule");
    await openNavAndClick(page, "Student feedback");
    await page.waitForURL("**/tutor/feedback");

    await expect(
      page.getByRole("heading", { name: "Student feedback", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "How students answered" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "What helped" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "What got in the way" }),
    ).toBeVisible();
    await expect(page.getByText("Mia Chen")).toHaveCount(0);
    await expect(page.getByText("E2E feedback")).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await page.getByRole("link", { name: "Last 30 days" }).click();
    await expect(page).toHaveURL(/days=30/);
    await expect(
      page.getByRole("heading", { name: "Not enough feedback yet" }),
    ).toBeVisible();
    await expect(page.getByText("Mia Chen")).toHaveCount(0);
  });
});
