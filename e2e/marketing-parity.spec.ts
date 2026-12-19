import { expect, test, type Locator, type Page } from "@playwright/test";

const PASSWORD = "contour-demo-123";

type SummaryTile = { key: string; label: string; value: number };

async function readSummary(scope: Locator): Promise<SummaryTile[]> {
  return scope.locator("[data-summary-key]").evaluateAll((tiles) =>
    tiles.map((tile) => ({
      key: tile.getAttribute("data-summary-key") ?? "",
      label:
        tile.querySelector("[data-summary-label]")?.textContent?.trim() ?? "",
      value: Number(tile.getAttribute("data-summary-value") ?? "0"),
    })),
  );
}

function expectReconciled(tiles: SummaryTile[]) {
  const total = tiles.find((tile) => tile.key === "total");
  const parts = tiles.filter((tile) => tile.key !== "total");
  expect(total).toBeDefined();
  expect(parts).toHaveLength(4);
  expect(parts.reduce((sum, tile) => sum + tile.value, 0)).toBe(total!.value);
}

async function signInAs(page: Page, email: string, expectedPath: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(`**${expectedPath}`);
}

test("landing preview stays readable and contained across widths", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const preview = page.locator("[data-preview-summary]");
  await expect(preview).toBeVisible();

  for (const width of [1440, 1024, 768, 390, 320] as const) {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
    });
    const problems = await page.evaluate(() => {
      const found: string[] = [];
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      if (overflow > 1) {
        found.push(`page overflows horizontally by ${Math.round(overflow)}px`);
      }
      const labels = Array.from(
        document.querySelectorAll("[data-preview-summary] [data-summary-label]"),
      );
      if (labels.length !== 5) found.push(`expected 5 preview labels, saw ${labels.length}`);
      for (const label of labels) {
        const fontSize = Number.parseFloat(getComputedStyle(label).fontSize);
        if (fontSize < 11.9) {
          found.push(`preview label "${label.textContent}" renders at ${fontSize}px`);
        }
      }
      return found;
    });
    expect(problems, `landing page at ${width}px`).toEqual([]);
    await expect(preview.locator("[data-summary-key]")).toHaveCount(5);
  }
});

test("landing hero summary matches the real student dashboard and reconciles", async ({
  page,
}) => {
  await page.goto("/");
  const preview = page.locator("[data-preview-summary]");
  await expect(preview).toBeVisible();
  const previewTiles = await readSummary(preview);

  expect(previewTiles.map((tile) => tile.key)).toEqual([
    "scheduled",
    "completed",
    "cancelled",
    "no_show",
    "total",
  ]);
  expect(previewTiles.map((tile) => tile.label)).toEqual([
    "Scheduled",
    "Completed",
    "Cancelled",
    "No show",
    "Total bookings",
  ]);
  expectReconciled(previewTiles);

  await signInAs(page, "mia.chen@example.com", "/dashboard");
  const summary = page.locator(
    'section[aria-label="Consultation summary"]',
  );
  await expect(summary).toBeVisible();
  const dashboardTiles = await readSummary(summary);

  expect(dashboardTiles.map((tile) => tile.key)).toEqual(
    previewTiles.map((tile) => tile.key),
  );
  expect(dashboardTiles.map((tile) => tile.label)).toEqual(
    previewTiles.map((tile) => tile.label),
  );
  expectReconciled(dashboardTiles);
});
