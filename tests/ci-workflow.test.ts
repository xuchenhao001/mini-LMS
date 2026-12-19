import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { REPO_ROOT } from "./helpers/source-policy";

const workflow = fs
  .readFileSync(path.join(REPO_ROOT, ".github/workflows/ci.yml"), "utf8")
  .replace(/\r\n/g, "\n");
const vercelConfig = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, "vercel.json"), "utf8"),
) as {
  git?: { deploymentEnabled?: Record<string, boolean> };
};
const packageJson = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"),
) as { scripts: Record<string, string> };
const releaseDocs = fs
  .readFileSync(path.join(REPO_ROOT, "docs/cicd.md"), "utf8")
  .replace(/\r\n/g, "\n");
const REQUIRED_CHECKS = [
  "Lint, typecheck, unit tests and build",
  "Database rules, integration and browser E2E",
] as const;

describe("CI/CD pipeline contract", () => {
  it("runs CI on PRs, main pushes and manual dispatch with optional full tests", () => {
    expect(workflow).toContain("pull_request:");
    expect(workflow).toMatch(/push:\s*\n\s*branches: \[main\]/);
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("run_full_tests:");
    expect(workflow).toContain("permissions:\n  contents: read");
  });

  it("orders production migrations before Vercel deployment and locks releases", () => {
    const migrateIndex = workflow.indexOf("  migrate-production:");
    const deployIndex = workflow.indexOf("  deploy-production:");
    expect(migrateIndex).toBeGreaterThan(-1);
    expect(deployIndex).toBeGreaterThan(migrateIndex);
    expect(workflow).toMatch(
      /migrate-production:[\s\S]*?needs: \[quality, database-and-e2e\]/,
    );
    expect(workflow).toMatch(
      /deploy-production:[\s\S]*?needs: \[migrate-production\]/,
    );
    expect(workflow.match(/group: production-release/g)).toHaveLength(2);
    expect(workflow).toContain("cancel-in-progress: false");
    expect(workflow).toContain("environment: production");
    expect(workflow).toMatch(
      /migrate-production:[\s\S]*?needs\.database-and-e2e\.result == 'success' \|\| needs\.database-and-e2e\.result == 'skipped'/,
    );
  });

  it("deploys with Vercel remote builds instead of building in Actions", () => {
    const deployIndex = workflow.indexOf("  deploy-production:");
    const deploySection = workflow.slice(deployIndex);
    expect(deploySection).toContain("pnpm dlx vercel@69.4.0 deploy");
    expect(deploySection).toContain("--prod");
    expect(deploySection).toContain("--verify");
    expect(deploySection).not.toContain("--prebuilt");
    expect(deploySection).not.toContain("vercel@69.4.0 build");
    expect(vercelConfig.git?.deploymentEnabled?.main).toBe(false);
  });

  it("uses the pinned Supabase CLI from pnpm and a minimal local stack", () => {
    expect(workflow).not.toContain("supabase/setup-cli");
    expect(workflow).toContain("pnpm exec supabase db push");
    expect(workflow).toContain("supabase start -x");
    expect(workflow).toMatch(/services="[^"]*studio[^"]*realtime[^"]*"/);
    expect(workflow).toContain("pnpm exec supabase stop --no-backup || true");
  });

  it("gates full DB/E2E work to PRs or manual full runs, keeping main releases fast", () => {
    expect(workflow).toContain(
      "if: ${{ github.event_name == 'pull_request' || (github.event_name == 'workflow_dispatch' && inputs.run_full_tests == true) }}",
    );
    expect(workflow).toContain("pnpm test:e2e");
    expect(workflow).toContain("pnpm db:seed-scale");
    expect(workflow).toContain("e2e/scale-collections.spec.ts");
    expect(workflow).toContain('RUN_SCALE_E2E: "1"');
    expect(workflow).toContain("pnpm db:test");
    expect(workflow).toContain("pnpm test:integration");
    expect(workflow).not.toContain("Detect which suites to run");
  });

  it("checks generated database types for drift with the canonical formatter", () => {
    const driftIndex = workflow.indexOf("Check generated database types are current");
    expect(driftIndex).toBeGreaterThan(-1);
    const driftBlock = workflow.slice(driftIndex, driftIndex + 260);
    expect(driftBlock).toContain("pnpm db:types");
    expect(driftBlock).toContain(
      "git diff --exit-code -- lib/supabase/database.types.ts",
    );
    expect(packageJson.scripts["db:types"]).toContain(
      "oxfmt lib/supabase/database.types.ts",
    );
    expect(packageJson.scripts["db:types:local"]).toBeUndefined();
  });

  it("keeps required-check names aligned with the main ruleset documentation", () => {
    for (const check of REQUIRED_CHECKS) {
      expect(workflow, `workflow job ${check}`).toContain(`name: ${check}`);
      expect(releaseDocs, `documented required check ${check}`).toContain(check);
    }
    expect(releaseDocs).toContain("main-solo-maintainer");
    expect(releaseDocs).toContain("zero approving reviews");
    expect(releaseDocs).toContain("up-to-date branch");
  });

  it("does not use deprecated Node 20 action releases", () => {
    for (const action of [
      "actions/checkout@v4",
      "actions/setup-node@v4",
      "pnpm/action-setup@v4",
      "actions/cache@v4",
      "actions/upload-artifact@v4",
    ]) {
      expect(workflow, action).not.toContain(action);
    }
  });
});
