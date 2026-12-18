// Manual end-to-end smoke test for the pre-booking brief assistant.
//
// Usage (local Supabase stack running, demo seed loaded):
//   node scripts/smoke-assistant.mjs            # fallback mode (no key needed)
//   OPENROUTER_API_KEY=... EXPECT_AI=1 node scripts/smoke-assistant.mjs
//
// Set SMOKE_BASE_URL to reuse an already-running app instead of starting
// `next dev` on SMOKE_PORT (default 3100). Set SMOKE_SCREENSHOT_DIR to choose
// where the screenshot is written (defaults to the OS temp directory).

import { execSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium } from "@playwright/test";

const hasApiKey = Boolean(process.env.OPENROUTER_API_KEY?.trim());
const EXPECT_AI = process.env.EXPECT_AI
  ? process.env.EXPECT_AI === "1"
  : hasApiKey;
const existingBaseUrl = process.env.SMOKE_BASE_URL?.trim();
const port = Number(process.env.SMOKE_PORT ?? 3100);
// Use `localhost` (not 127.0.0.1) so Next.js dev treats requests as same-origin
// and serves HMR/client chunks, which React needs for hydration.
const baseUrl = existingBaseUrl || `http://localhost:${port}`;
const screenshotDir = process.env.SMOKE_SCREENSHOT_DIR || join(tmpdir(), "opencode");
const screenshotPath = join(
  screenshotDir,
  `brief-assistant-${EXPECT_AI ? "ai" : "fallback"}.png`,
);

const BRIEF =
  "VCE Maths Methods 1/2 — I'm stuck on chain rule and integration by parts. I tried the textbook questions and keep getting the quotient rule wrong. I want to work through a few examples before my SAC.";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function localSupabaseConfig() {
  const raw = execSync("pnpm exec supabase status -o json", {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  const parsed = JSON.parse(raw.slice(start, end + 1));
  const key = parsed.PUBLISHABLE_KEY ?? parsed.ANON_KEY;
  if (!parsed.API_URL || !key) {
    throw new Error("Could not read local Supabase URL/key from `supabase status`.");
  }
  return { url: parsed.API_URL, key };
}

async function waitForServer(url, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "no response yet";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}/login`, { redirect: "manual" });
      if (response.status < 500) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await sleep(1000);
  }
  throw new Error(`Server at ${url} did not become ready (${lastError}).`);
}

function startDevServer(logSink) {
  const supabase = localSupabaseConfig();
  const child = spawn(`pnpm dev --port ${port}`, {
    cwd: process.cwd(),
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: supabase.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabase.key,
      NEXT_PUBLIC_SITE_URL: baseUrl,
      NEXT_TELEMETRY_DISABLED: "1",
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "",
    },
  });

  const capture = (chunk) => {
    logSink.text = (logSink.text + chunk.toString()).slice(-6000);
  };
  child.stdout?.on("data", capture);
  child.stderr?.on("data", capture);
  return child;
}

function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === "win32") {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  } catch {
    // Process already stopped.
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

/** Waits until React has attached to the server-rendered buttons. */
async function waitForHydration(page) {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("button")).some((button) =>
        Object.keys(button).some((key) => key.startsWith("__reactProps")),
      ),
    null,
    { timeout: 30_000 },
  );
}

let server = null;
let browser = null;
const serverLog = { text: "" };

try {
  if (!existingBaseUrl) {
    server = startDevServer(serverLog);
    await waitForServer(baseUrl);
  }

  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await waitForHydration(page);
  await page.getByLabel("Email address").fill("mia.chen@example.com");
  await page.getByLabel("Password").fill("contour-demo-123");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 30_000 });

  await page.goto(`${baseUrl}/consultations/new`, {
    waitUntil: "domcontentloaded",
  });
  await waitForHydration(page);
  const reason = page.getByLabel("Reason for consultation");
  await reason.fill(BRIEF);

  await page.getByRole("button", { name: /^check my brief$/i }).click();
  await page
    .getByRole("heading", { name: "Brief check" })
    .waitFor({ state: "visible", timeout: 30_000 });
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll("button")).some(
        (button) =>
          /check again/i.test(button.textContent ?? "") && !button.disabled,
      ),
    null,
    { timeout: 60_000 },
  );

  const panel = page.locator("#brief-assistant-panel");
  const panelText = await panel.innerText();
  const fallback = panelText.includes("AI suggestions aren't available right now");
  const ai = !fallback && panelText.includes("What we understood");

  assert(
    panelText.includes("Make your brief stronger"),
    "checklist section should render",
  );
  assert(
    panelText.includes("Official sources"),
    "official sources section should render for a Maths Methods brief",
  );
  assert(
    (await panel.locator('a[href^="https://www.vcaa.vic.edu.au/"]').count()) > 0,
    "at least one VCAA source link should render",
  );
  assert(
    panelText.includes("AI suggestions can be wrong"),
    "disclaimer should render",
  );

  let draftApplied = false;
  let feedbackStatus = null;

  if (EXPECT_AI) {
    assert(!fallback, "expected AI mode but the response fell back");
    assert(ai, "expected the AI 'What we understood' section");
    assert(
      panelText.includes("Suggested wording"),
      "expected the AI draft to render",
    );

    const draft = (
      await panel.locator(".whitespace-pre-line").first().innerText()
    ).trim();
    assert(draft.length > 0 && draft.length <= 1000, "draft should be 1–1000 chars");

    await page.getByRole("button", { name: "Use this wording" }).click();
    assert(
      (await reason.inputValue()).trim() === draft,
      "Use this wording should fill the reason textarea",
    );
    assert(
      await page.getByText("Added to your brief").isVisible(),
      "applied state should be visible",
    );
    draftApplied = true;

    const feedbackResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/api/assistant/feedback") &&
        response.request().method() === "POST",
      { timeout: 15_000 },
    );
    await page
      .getByRole("button", { name: "This check was helpful" })
      .click();
    feedbackStatus = (await feedbackResponse).status();
    assert(feedbackStatus === 201, "feedback endpoint should return 201");
    await page
      .getByText("Thanks — your feedback helps improve this tool.")
      .waitFor({ state: "visible", timeout: 10_000 });

    await reason.fill(`${BRIEF} Extra context.`);
    await page
      .getByText("You've edited your brief since this check.")
      .waitFor({ state: "visible", timeout: 5_000 });
  } else {
    assert(fallback, "expected fallback mode without an API key");
    assert(!ai, "fallback mode should not show the AI section");
    assert(
      !(await page.getByRole("button", { name: "Use this wording" }).count()),
      "fallback mode should not offer an AI draft",
    );
  }

  await panel.scrollIntoViewIfNeeded();
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: screenshotPath, fullPage: true });

  assert(
    consoleErrors.length === 0,
    `unexpected browser console errors: ${consoleErrors.join(" | ")}`,
  );
  assert(
    pageErrors.length === 0,
    `unexpected page errors: ${pageErrors.join(" | ")}`,
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        ...(EXPECT_AI
          ? { expected: "ai" }
          : { expected: "fallback" }),
        observed: ai ? "ai" : fallback ? "fallback" : "unknown",
        draftApplied,
        feedbackStatus,
        sourcesListed: await panel.locator('a[href^="https://"]').count(),
        screenshot: screenshotPath,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    "Smoke test failed:",
    error instanceof Error ? error.message : error,
  );
  if (serverLog.text.trim()) {
    console.error("Server log tail:\n", serverLog.text);
  }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  stopServer(server);
}
