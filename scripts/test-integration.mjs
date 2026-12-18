#!/usr/bin/env node
// Runs the opt-in PostgREST/RLS integration tests against the LOCAL Supabase
// stack. Reads the API URL and publishable key from `supabase status -o json`
// (a local-only command) so it never needs or touches a remote project.
import { spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";

function runPnpm(args, options = {}) {
  return spawnSync("pnpm", args, {
    encoding: "utf8",
    shell: isWindows,
    ...options,
  });
}

const status = runPnpm(["exec", "supabase", "status", "-o", "json"]);
if (status.status !== 0) {
  console.error(
    "Local Supabase stack is not running. Start it with `pnpm db:start` (Docker required).",
  );
  if (status.stderr) console.error(String(status.stderr).trim());
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(status.stdout);
} catch {
  console.error("Could not parse `supabase status -o json` output.");
  process.exit(1);
}

const url = parsed.API_URL;
const key = parsed.PUBLISHABLE_KEY ?? parsed.ANON_KEY;
if (!url || !key) {
  console.error("Local Supabase status did not include API_URL and a publishable key.");
  process.exit(1);
}

const result = runPnpm(["exec", "vitest", "run", "tests/integration"], {
  stdio: "inherit",
  env: {
    ...process.env,
    RUN_SUPABASE_INTEGRATION: "1",
    SUPABASE_INTEGRATION_URL: url,
    SUPABASE_INTEGRATION_KEY: key,
  },
});

process.exit(result.status ?? 1);
