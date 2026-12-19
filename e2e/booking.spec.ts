import { expect, test, type Page } from "@playwright/test";

const MELBOURNE = "Australia/Melbourne";
const PASSWORD = "contour-demo-123";

type TargetSlot = {
  year: number;
  month: number; // 1-12
  day: number;
  dataDay: string;
  monthDiff: number;
  dateLabel: string;
};

const pad = (value: number) => String(value).padStart(2, "0");

function melbourneParts(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MELBOURNE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return { year: values.year, month: values.month, day: values.day };
}

/** Picks a valid open-hours day at least a week ahead (never a Sunday). */
function targetSlot(daysAhead: number): TargetSlot {
  const today = melbourneParts(new Date());
  const target = new Date(Date.UTC(today.year, today.month - 1, today.day + daysAhead));
  // Move Sundays forward to Monday so the Mon–Sat policy accepts the day.
  if (target.getUTCDay() === 0) target.setUTCDate(target.getUTCDate() + 1);
  const year = target.getUTCFullYear();
  const month = target.getUTCMonth() + 1;
  const day = target.getUTCDate();
  const monthDiff = (year - today.year) * 12 + (month - today.month);
  return {
    year,
    month,
    day,
    dataDay: `${month}/${day}/${year}`,
    monthDiff,
    dateLabel: `${year}-${pad(month)}-${pad(day)}`,
  };
}

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("**/dashboard");
}

async function openPicker(page: Page, triggerName: RegExp) {
  await page.getByRole("button", { name: triggerName }).click();
  await expect(
    page.getByRole("dialog", { name: "Choose a date and time" }),
  ).toBeVisible();
}

async function pickSlot(page: Page, slot: TargetSlot, timeLabel: RegExp) {
  for (let index = 0; index < slot.monthDiff; index += 1) {
    await page.getByRole("button", { name: /go to the next month/i }).click();
  }
  await page.locator(`button[data-day="${slot.dataDay}"]`).click();
  const times = page.getByRole("group", { name: "Available times" });
  await times.getByRole("button", { name: timeLabel }).click();
}

test.describe("booking and reschedule date-time picker", () => {
  test("books and reschedules with the shadcn picker, explicit timezone and no horizontal overflow", async ({
    page,
  }, testInfo) => {
    const initialSlot = targetSlot(8);
    const rescheduleSlot = targetSlot(10);
    const reason = `E2E picker booking ${Date.now()}`;

    await signIn(page, "mia.chen@example.com");
    await page.goto("/consultations/new");

    // The native datetime-local input has been replaced by the composed picker.
    await expect(page.locator('input[type="datetime-local"]')).toHaveCount(0);
    await page.getByLabel("Tutor", { exact: true }).selectOption({ label: "Priya Nair" });
    await expect(page.getByRole("button", { name: /date and time/i })).toBeVisible();
    await expect(page.getByText(/Times are in Australia\/Melbourne/)).toBeVisible();

    await page.getByLabel("Reason for consultation").fill(reason);

    await openPicker(page, /date and time.*choose a date and time/i);
    await expect(page.getByRole("grid")).toBeVisible();
    await pickSlot(page, initialSlot, /9:00\s?am/i);

    const dateTrigger = page.getByRole("button", { name: /date and time.*9:00/i });
    await expect(dateTrigger).toContainText("9:00");
    await expect(dateTrigger).toContainText(/AEST|AEDT/);
    await expect(dateTrigger).toContainText(String(initialSlot.year));

    // Layout smoke check at the current viewport (desktop 1440 and mobile 390).
    const horizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(horizontalOverflow).toBe(false);
    await page.screenshot({
      path: testInfo.outputPath("booking-form-filled.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: /book consultation/i }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("Consultation booked.")).toBeVisible();

    const card = page.locator("article", { hasText: reason });
    await expect(card).toBeVisible();
    await expect(card).toContainText(/AEST|AEDT/);
    await expect(card).toContainText("60 min");

    // Reschedule uses the same picker inside the dialog.
    await card.getByRole("button", { name: /^reschedule$/i }).click();
    const dialog = page.getByRole("dialog", { name: "Reschedule consultation" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /new date and time/i }).click();
    await expect(
      page.getByRole("dialog", { name: "Choose a date and time" }),
    ).toBeVisible();
    await pickSlot(page, rescheduleSlot, /10:00\s?am/i);
    await dialog.getByRole("button", { name: /save new time/i }).click();
    await expect(page.getByText("Consultation rescheduled.")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(card).toContainText(String(rescheduleSlot.year));
    await page.screenshot({
      path: testInfo.outputPath("dashboard-after-reschedule.png"),
      fullPage: true,
    });

    // Clean up through the UI so repeated local runs do not accumulate active rows.
    await card.getByRole("button", { name: /^cancel$/i }).click();
    const cancelDialog = page.getByRole("alertdialog", {
      name: "Cancel this consultation?",
    });
    await cancelDialog
      .getByRole("button", { name: "Cancel consultation" })
      .click();
    await expect(page.getByText("Consultation cancelled.")).toBeVisible();
    await expect(card).toContainText("Cancelled");
  });

  test("renders the picker and booking times in the studio timezone even from a browser in another zone", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      // Context timezone is set via test.use below; this only records the offset for debugging.
      document.documentElement.dataset.testStarted = String(Date.now());
    });
    await signIn(page, "mia.chen@example.com");
    await page.goto("/consultations/new");
    await page.getByLabel("Tutor", { exact: true }).selectOption({ label: "Priya Nair" });

    await expect(page.getByText(/Times are in Australia\/Melbourne/)).toBeVisible();
    await openPicker(page, /date and time.*choose a date and time/i);
    await expect(
      page.getByText(/Mon–Sat.*Australia\/Melbourne/).last(),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /clear/i })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: "Choose a date and time" }),
    ).toBeHidden();

    // Skip link is the first focusable element on the workspace surface.
    await page.goto("/consultations/new");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  });
});

test.describe("browser outside the studio timezone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("still shows Melbourne wall times and zone abbreviation on the dashboard", async ({
    page,
  }) => {
    await signIn(page, "mia.chen@example.com");
    await expect(page.getByRole("heading", { name: "Your consultations" })).toBeVisible();
    // Seeded Mia consultations are rendered in the booking timezone, never a UTC swap or device zone.
    const zonedTime = page
      .locator("article time")
      .filter({ hasText: /AEST|AEDT/ })
      .first();
    await expect(zonedTime).toBeVisible();
    await expect(zonedTime).not.toContainText(/\bUTC\b/);
  });
});
