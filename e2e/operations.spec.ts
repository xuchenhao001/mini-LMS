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
    await expect(page.getByRole("heading", { name: "Leave requests" })).toBeVisible();
    await expect(page.getByText("Record leave directly")).toBeVisible();
  });

  test("admin can manage people, scheduling settings and audit", async ({ page }) => {
    await signInAs(page, "admin@contour.example", "/dashboard");

    await openNavAndClick(page, "People & roles");
    await expect(page.getByRole("heading", { name: "People & roles" })).toBeVisible();
    await expect(page.getByText("Priya Nair").first()).toBeVisible();

    await openNavAndClick(page, "Settings");
    await expect(page.getByRole("heading", { name: "Scheduling settings" })).toBeVisible();
    await expect(page.getByLabel("Organisation time zone")).toBeVisible();

    await openNavAndClick(page, "Audit log");
    await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();

    await openNavAndClick(page, "All consultations");
    await expect(page.getByRole("heading", { name: "All consultations" })).toBeVisible();

    await openNavAndClick(page, "Notifications");
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  });
});
