import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { collectSourceFiles, REPO_ROOT } from "./helpers/source-policy";

/**
 * Signed-in workspace UI. Marketing (`app/page.tsx`), auth screens and brand
 * assets have their own art direction and are intentionally out of scope for
 * workspace density guardrails.
 */
function isWorkspaceUi(relativePath: string): boolean {
  if (!relativePath.endsWith(".tsx")) return false;
  if (relativePath.startsWith("app/(app)/")) return true;
  if (!relativePath.startsWith("components/")) return false;
  return ![
    "components/auth/",
    "components/brand/",
  ].some((prefix) => relativePath.startsWith(prefix));
}

const workspaceFiles = collectSourceFiles(["app", "components"]).filter((file) =>
  isWorkspaceUi(file.relativePath),
);

describe("workspace UI guardrails", () => {
  it("keeps workspace text at or above a 12px (0.75rem) floor", () => {
    const violations: string[] = [];
    const sizePattern = /\btext-\[(\d*\.?\d+)rem\]/g;

    for (const file of workspaceFiles) {
      for (const match of file.content.matchAll(sizePattern)) {
        const size = Number(match[1]);
        if (Number.isFinite(size) && size < 0.75) {
          const line = file.content.slice(0, match.index).split("\n").length;
          violations.push(
            `${file.relativePath}:${line} uses ${match[0]} (below 0.75rem)`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps the schedule week tile on the compact status badge, not the full pill", () => {
    const calendar = workspaceFiles.find(
      (file) =>
        file.relativePath === "components/schedule/schedule-calendar.tsx",
    );
    expect(calendar).toBeDefined();
    expect(calendar!.content).toContain('variant="compact"');
    expect(calendar!.content).not.toMatch(/<StatusBadge\s+status=\{consultation\.status\}\s*\/>/);
  });

  it("keeps the workspace frame and token guardrail sources discoverable", () => {
    // The workspace filter must actually cover workspace files; an empty scan
    // would make the font-size rule pass vacuously.
    expect(workspaceFiles.length).toBeGreaterThan(20);
    expect(
      workspaceFiles.some((file) => file.relativePath === "app/(app)/layout.tsx"),
    ).toBe(true);
  });

  it("keeps page-owned wide workspaces and the footer width hook wired up", () => {
    const css = fs.readFileSync(
      path.join(REPO_ROOT, "app/globals.css"),
      "utf8",
    );
    expect(css).toContain(".workspace-frame:has([data-workspace=\"wide\"]) .workspace-shell");
    expect(css).toContain(".workspace-frame:has([data-workspace=\"wide\"]) .workspace-footer");

    for (const page of [
      "app/(app)/tutor/schedule/page.tsx",
      "app/(app)/admin/schedule/page.tsx",
    ]) {
      const file = workspaceFiles.find((candidate) => candidate.relativePath === page);
      expect(file, `${page} must be included in workspace policy scans`).toBeDefined();
      expect(file!.content).toContain('data-workspace="wide"');
    }

    const layout = workspaceFiles.find(
      (file) => file.relativePath === "app/(app)/layout.tsx",
    );
    expect(layout?.content).toContain("workspace-frame");
    expect(layout?.content).toContain("workspace-shell");
    expect(layout?.content).toContain("workspace-footer");
  });

  it("keeps coarse-pointer button sizing on a class that survives Radix asChild slots", () => {
    const css = fs.readFileSync(
      path.join(REPO_ROOT, "app/globals.css"),
      "utf8",
    );
    expect(css).toContain("@media (pointer: coarse)");
    expect(css).toMatch(/\.ui-button[\s\S]*min-height:\s*2\.75rem/);
    expect(css).toMatch(/\.touch-target\s*\{[\s\S]*min-width:\s*2\.75rem/);

    const button = workspaceFiles.find(
      (file) => file.relativePath === "components/ui/button.tsx",
    );
    expect(button?.content).toContain('"ui-button group/button');
  });

  it("reserves the trailing close column in dialog headers", () => {
    const dialog = workspaceFiles.find(
      (file) => file.relativePath === "components/ui/dialog.tsx",
    );
    expect(dialog?.content).toMatch(/data-slot="dialog-header"[\s\S]*pr-10/);
  });
});
