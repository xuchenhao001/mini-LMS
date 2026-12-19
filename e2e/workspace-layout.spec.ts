import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "contour-demo-123";
const LAYOUT_WIDTHS = [
  1440,
  1280,
  1024,
  820,
  768,
  390,
  375,
  360,
  320,
] as const;

async function signInAs(page: Page, email: string, expectedPath: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(`**${expectedPath}`);
}

async function setWidth(page: Page, width: number) {
  await page.setViewportSize({
    width,
    height: width >= 1024 ? 900 : 844,
  });
  // Reduced-motion tests still settle on the next frame; wait for fonts and
  // two paint frames so measurements never observe a mid-resize layout.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
  await page.waitForTimeout(80);
}

type ScheduleGeometry = {
  problems: string[];
  events: number;
};

/**
 * Measures the rendered week panel and toolbar. Catches the class of bug that
 * page-level scrollWidth checks miss: a badge escaping its event tile, a day
 * header overflowing its column, clipped controls, or sub-12px workspace text.
 */
async function measureScheduleGeometry(
  page: Page,
  options: { week?: boolean } = {},
): Promise<ScheduleGeometry> {
  const checkWeek = options.week ?? true;
  return page.evaluate((includeWeek) => {
    const problems: string[] = [];
    const doc = document.documentElement;
    const pageOverflow = doc.scrollWidth - window.innerWidth;
    if (pageOverflow > 1) {
      problems.push(`page overflows horizontally by ${Math.round(pageOverflow)}px`);
    }

    const isVisible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return false;
      // Skip sr-only 1px boxes.
      return rect.width > 1.5 && rect.height > 1.5;
    };
    const label = (element: Element) =>
      (element.getAttribute("aria-label") ||
        element.getAttribute("data-event-id") ||
        element.textContent ||
        element.tagName)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 48);
    const outside = (
      inner: DOMRect,
      outer: DOMRect,
      tolerance = 1,
    ) =>
      inner.left < outer.left - tolerance ||
      inner.right > outer.right + tolerance ||
      inner.top < outer.top - tolerance ||
      inner.bottom > outer.bottom + tolerance;
    const overlap = (a: DOMRect, b: DOMRect) =>
      Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
      Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

    const toolbar = document.querySelector("[data-schedule-toolbar]");
    if (!toolbar) {
      problems.push("missing schedule toolbar");
    } else {
      const toolbarRect = toolbar.getBoundingClientRect();
      const controls = Array.from(toolbar.querySelectorAll("a, button")).filter(
        isVisible,
      );
      for (const control of controls) {
        const rect = control.getBoundingClientRect();
        if (outside(rect, toolbarRect)) {
          problems.push(`toolbar control "${label(control)}" escapes the toolbar`);
        }
      }
      for (let first = 0; first < controls.length; first += 1) {
        for (let second = first + 1; second < controls.length; second += 1) {
          const a = controls[first].getBoundingClientRect();
          const b = controls[second].getBoundingClientRect();
          if (overlap(a, b) > 1) {
            problems.push(
              `toolbar controls "${label(controls[first])}" [${Math.round(a.left)}..${Math.round(a.right)}] and "${label(controls[second])}" [${Math.round(b.left)}..${Math.round(b.right)}] overlap at viewport ${window.innerWidth}px`,
            );
          }
        }
      }
    }

    const week = includeWeek
      ? document.querySelector("[data-schedule-week]")
      : null;
    if (includeWeek && !week) {
      problems.push("missing week calendar panel");
    }
    const days = includeWeek
      ? Array.from(document.querySelectorAll("[data-schedule-week] [data-day]"))
      : [];
    if (week && days.length !== 7) {
      problems.push(`expected 7 day cells, found ${days.length}`);
    }

    const events = includeWeek
      ? document.querySelectorAll("[data-schedule-week] [data-event-id]")
      : document.querySelectorAll("[data-event-id]");
    if (includeWeek && days.length > 0 && events.length === 0) {
      problems.push("no sessions rendered in the seeded week");
    }

    for (const day of days) {
      const dayRect = day.getBoundingClientRect();
      const dayKey = day.getAttribute("data-day") ?? "unknown";

      for (const element of Array.from(day.querySelectorAll("*"))) {
        if (!isVisible(element)) continue;
        const rect = element.getBoundingClientRect();
        if (outside(rect, dayRect)) {
          problems.push(
            `day ${dayKey}: <${element.tagName.toLowerCase()}> "${label(element)}" escapes the day cell`,
          );
        }
        const hasText = Array.from(element.childNodes).some(
          (node) =>
            node.nodeType === Node.TEXT_NODE &&
            (node.textContent ?? "").trim().length > 0,
        );
        if (hasText) {
          const fontSize = Number.parseFloat(getComputedStyle(element).fontSize);
          if (fontSize < 11.9) {
            problems.push(
              `day ${dayKey}: text "${label(element)}" renders at ${fontSize}px`,
            );
          }
        }
      }

      for (const event of Array.from(day.querySelectorAll("[data-event-id]"))) {
        const eventRect = event.getBoundingClientRect();
        if (outside(eventRect, dayRect, 0.5)) {
          problems.push(
            `day ${dayKey}: event ${event.getAttribute("data-event-id")} escapes its day cell`,
          );
        }
        for (const child of Array.from(event.querySelectorAll("*"))) {
          if (!isVisible(child)) continue;
          const childRect = child.getBoundingClientRect();
          if (outside(childRect, eventRect)) {
            problems.push(
              `day ${dayKey}: <${child.tagName.toLowerCase()}> "${label(child)}" escapes its event tile`,
            );
          }
        }
      }
    }

    return {
      problems,
      events: events.length,
    };
  }, checkWeek);
}

test.describe("workspace layout regression", () => {
  // This suite drives its own viewport and touch contexts from 320px to 1440px,
  // so it only needs one Playwright project run.
  test.beforeEach(({}, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop-1440",
      "Covers desktop, tablet and touch viewports inside each test.",
    );
  });

  test("tutor schedule keeps week tiles, controls and type inside their containers at every width", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signInAs(page, "priya.nair@contour.example", "/tutor/schedule");
    await expect(page.locator("[data-schedule-week]")).toBeVisible();

    for (const width of LAYOUT_WIDTHS) {
      await setWidth(page, width);
      const geometry = await measureScheduleGeometry(page);
      expect(
        geometry.problems,
        `tutor schedule week at ${width}px`,
      ).toEqual([]);
      expect(geometry.events).toBeGreaterThan(0);
    }

    // Month view shares the toolbar, day buttons and selected-day session tiles.
    const policyDate = await currentPolicyDate(page);
    for (const width of LAYOUT_WIDTHS) {
      await setWidth(page, width);
      await page.goto(`/tutor/schedule?view=month&date=${policyDate}`);
      await expect(
        page.getByRole("region", { name: "Month calendar" }),
      ).toBeVisible();
      const monthGeometry = await measureScheduleGeometry(page, { week: false });
      expect(
        monthGeometry.problems,
        `tutor schedule month at ${width}px`,
      ).toEqual([]);
      const dayButtons = await page
        .getByRole("region", { name: "Month calendar" })
        .locator("button[aria-pressed]")
        .count();
      expect(dayButtons).toBeGreaterThanOrEqual(28);
      const agendaEvents = await page.locator("[data-event-id]").count();
      if (agendaEvents > 0) {
        const fonts = await page.evaluate(() => {
          const containers = Array.from(
            document.querySelectorAll("[data-event-id]"),
          );
          const small: string[] = [];
          for (const container of containers) {
            for (const element of Array.from(container.querySelectorAll("*"))) {
              const rect = element.getBoundingClientRect();
              if (rect.width <= 1.5 || rect.height <= 1.5) continue;
              const hasText = Array.from(element.childNodes).some(
                (node) =>
                  node.nodeType === Node.TEXT_NODE &&
                  (node.textContent ?? "").trim().length > 0,
              );
              if (
                hasText &&
                Number.parseFloat(getComputedStyle(element).fontSize) < 11.9
              ) {
                small.push((element.textContent ?? "").trim().slice(0, 40));
              }
            }
          }
          return small;
        });
        expect(fonts, `month agenda type floor at ${width}px`).toEqual([]);
      }
    }
  });

  test("team schedule week and dialog controls stay inside their containers", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signInAs(page, "coordinator@contour.example", "/admin/schedule");
    await expect(page.locator("[data-schedule-week]")).toBeVisible();

    const filter = page.getByLabel("Filter by tutor");
    for (const width of LAYOUT_WIDTHS) {
      await setWidth(page, width);
      const geometry = await measureScheduleGeometry(page);
      expect(
        geometry.problems,
        `team schedule week at ${width}px`,
      ).toEqual([]);
      const filterBox = await filter.boundingBox();
      expect(filterBox, `tutor filter bounding box at ${width}px`).not.toBeNull();
      expect(filterBox!.x).toBeGreaterThanOrEqual(0);
      expect(filterBox!.x + filterBox!.width).toBeLessThanOrEqual(width + 1);
    }

    await setWidth(page, 390);
    await page.locator("[data-event-id]").first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-status]").first()).toBeVisible();
    const dialogGeometry = await page.evaluate(() => {
      const dialogEl = document.querySelector('[role="dialog"]');
      const close = dialogEl?.querySelector('[data-slot="dialog-close"]');
      const badge = dialogEl?.querySelector("[data-status]");
      if (!dialogEl || !close || !badge) return null;
      const d = dialogEl.getBoundingClientRect();
      const c = close.getBoundingClientRect();
      const b = badge.getBoundingClientRect();
      const overlap =
        Math.max(0, Math.min(c.right, b.right) - Math.max(c.left, b.left)) *
        Math.max(0, Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top));
      return {
        overlap,
        closeInside:
          c.left >= d.left && c.right <= d.right && c.top >= d.top && c.bottom <= d.bottom,
        badgeInside: b.left >= d.left && b.right <= d.right && b.top >= d.top && b.bottom <= d.bottom,
      };
    });
    expect(dialogGeometry).not.toBeNull();
    expect(dialogGeometry!.overlap).toBe(0);
    expect(dialogGeometry!.closeInside).toBe(true);
    expect(dialogGeometry!.badgeInside).toBe(true);
  });

  test("session dialog reserves the close control and keeps it pinned while scrolling", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signInAs(page, "priya.nair@contour.example", "/tutor/schedule");

    for (const width of [1440, 390, 320] as const) {
      await setWidth(page, width);
      const event = page.locator("[data-schedule-week] [data-event-id]").first();
      await expect(event).toBeVisible();
      await event.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();

      const geometry = await page.evaluate(() => {
        const dialogEl = document.querySelector('[role="dialog"]');
        const close = dialogEl?.querySelector('[data-slot="dialog-close"]');
        const badge = dialogEl?.querySelector("[data-status]");
        const scroll = dialogEl?.querySelector("[data-dialog-scroll]");
        if (!dialogEl || !close || !badge) return null;
        const d = dialogEl.getBoundingClientRect();
        const c = close.getBoundingClientRect();
        const b = badge.getBoundingClientRect();
        const overlapX = Math.min(c.right, b.right) - Math.max(c.left, b.left);
        const overlapY = Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top);
        return {
          overlap: Math.max(0, overlapX) * Math.max(0, overlapY),
          gap: c.left - b.right,
          closeInside:
            c.left >= d.left && c.right <= d.right && c.top >= d.top && c.bottom <= d.bottom,
          badgedInside: b.left >= d.left && b.right <= d.right && b.top >= d.top && b.bottom <= d.bottom,
          scrollable: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : false,
        };
      });
      expect(geometry, `dialog geometry at ${width}px`).not.toBeNull();
      expect(geometry!.overlap, `close/badge overlap at ${width}px`).toBe(0);
      expect(geometry!.gap, `gap after badge at ${width}px`).toBeGreaterThanOrEqual(0);
      expect(geometry!.closeInside).toBe(true);
      expect(geometry!.badgedInside).toBe(true);

      const close = dialog.locator('[data-slot="dialog-close"]');
      const before = await close.boundingBox();
      if (geometry!.scrollable) {
        await dialog
          .locator("[data-dialog-scroll]")
          .evaluate((element) => {
            element.scrollTop = element.scrollHeight;
          });
        const after = await close.boundingBox();
        expect(after?.x).toBeCloseTo(before?.x ?? -1, 0);
        expect(after?.y).toBeCloseTo(before?.y ?? -1, 0);
      }
      await expect(close).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });

  test("touch view keeps calendar, mobile navigation and dialog controls at least 44px tall", async ({
    baseURL,
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await signInAs(page, "priya.nair@contour.example", "/tutor/schedule");

    const measureControls = (scopeSelector: string) =>
      page.evaluate((selector) => {
        const scope = document.querySelector(selector);
        if (!scope) return [{ label: `missing scope ${selector}`, height: 0 }];
        const failures: Array<{ label: string; height: number }> = [];
        for (const element of Array.from(
          scope.querySelectorAll("a, button, summary, [role='button']"),
        )) {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          if (style.display === "none" || style.visibility === "hidden") continue;
          if (rect.width <= 1.5 || rect.height <= 1.5) continue;
          if (rect.height < 43.5) {
            failures.push({
              label: (
                element.getAttribute("aria-label") ||
                element.textContent ||
                element.tagName
              )
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 48),
              height: Math.round(rect.height * 10) / 10,
            });
          }
        }
        return failures;
      }, scopeSelector);

    await expect(page.locator("[data-schedule-week]")).toBeVisible();
    expect(await measureControls("[data-schedule-toolbar]")).toEqual([]);
    expect(await measureControls("[data-schedule-week]")).toEqual([]);

    // Mobile navigation sheet: links and sign out must meet the touch minimum.
    const coarse = await page.evaluate(() => ({
      matches: window.matchMedia("(pointer: coarse)").matches,
      touchPoints: navigator.maxTouchPoints,
    }));
    expect(coarse.matches, JSON.stringify(coarse)).toBe(true);
    const menuButton = page.getByRole("button", { name: "Open navigation menu" });
    const menuBox = await menuButton.boundingBox();
    expect(menuBox!.height).toBeGreaterThanOrEqual(43.5);
    expect(menuBox!.width).toBeGreaterThanOrEqual(43.5);
    await menuButton.click();
    const navDialog = page.getByRole("dialog");
    await expect(navDialog).toBeVisible();
    await expect(navDialog.getByRole("link", { name: "My schedule" })).toBeVisible();
    expect(await measureControls('[role="dialog"]')).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(navDialog).toBeHidden();

    // Session dialog controls (close, actions, footer).
    await page.locator("[data-schedule-week] [data-event-id]").first().click();
    const sessionDialog = page.getByRole("dialog");
    await expect(sessionDialog).toBeVisible();
    // Let the dialog's open animation reach its resting scale before measuring.
    await page.waitForTimeout(120);
    expect(await measureControls('[role="dialog"]')).toEqual([]);
    await context.close();
  });

  test("workspace routes keep controls and headings inside the viewport across widths", async ({
    baseURL,
    browser,
  }) => {
    test.setTimeout(180_000);
    const roles = [
      {
        email: "admin@contour.example",
        start: "/dashboard",
        routes: [
          "/dashboard",
          "/admin/feedback",
          "/admin",
          "/admin/people",
          "/admin/leave",
          "/admin/cover",
          "/admin/audit",
          "/notifications",
        ],
      },
      {
        email: "priya.nair@contour.example",
        start: "/tutor/schedule",
        routes: ["/tutor/feedback", "/tutor/leave"],
      },
      {
        email: "mia.chen@example.com",
        start: "/dashboard",
        routes: ["/dashboard", "/consultations/new"],
      },
    ] as const;

    for (const role of roles) {
      const context = await browser.newContext({
        baseURL,
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await signInAs(page, role.email, role.start);

      for (const route of role.routes) {
        await page.goto(route);
        await expect(page.locator("main h1").first()).toBeVisible();

        for (const width of [1440, 1024, 768, 390, 320] as const) {
          await setWidth(page, width);
          const problems = await page.evaluate(() => {
            const found: string[] = [];
            const overflow =
              document.documentElement.scrollWidth - window.innerWidth;
            if (overflow > 1) {
              found.push(`page overflows horizontally by ${Math.round(overflow)}px`);
            }

            const controls = Array.from(
              document.querySelectorAll(
                "main a, main button, main select, main h1, main h2",
              ),
            );
            for (const control of controls) {
              if (
                control.closest(
                  '[data-slot="table-container"], [data-schedule-week], [data-schedule-toolbar]',
                )
              ) {
                continue;
              }
              const rect = control.getBoundingClientRect();
              const style = getComputedStyle(control);
              if (style.display === "none" || style.visibility === "hidden") continue;
              if (rect.width <= 1.5 || rect.height <= 1.5) continue;
              if (rect.left < -1 || rect.right > window.innerWidth + 1) {
                const text = (
                  control.getAttribute("aria-label") ||
                  control.textContent ||
                  control.tagName
                )
                  .replace(/\s+/g, " ")
                  .trim()
                  .slice(0, 44);
                found.push(
                  `<${control.tagName.toLowerCase()}> "${text}" spans ${Math.round(rect.left)}..${Math.round(rect.right)} in a ${window.innerWidth}px viewport`,
                );
              }
            }
            return found;
          });

          expect(problems, `${role.email} ${route} at ${width}px`).toEqual([]);
        }
      }
      await context.close();
    }
  });
});

/**
 * Reads the date query the application itself renders for "Today", so month
 * checks use the organisation's current date instead of the test runner's.
 */
async function currentPolicyDate(page: Page): Promise<string> {
  const href = await page
    .getByRole("link", { name: "Today", exact: true })
    .first()
    .getAttribute("href");
  const date = href ? new URL(href, "http://localhost").searchParams.get("date") : null;
  if (!date) throw new Error("Could not read Today link date");
  return date;
}
