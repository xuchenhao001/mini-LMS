import fs from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { collectSourceFiles, REPO_ROOT, walkNodes } from "./helpers/source-policy";

const BUILD_CONTROL_VARS = new Set(["NODE_ENV", "NEXT_DIST_DIR"]);
const PUBLIC_ENV_VARS = new Set([
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SITE_URL",
]);

function sourceEnvVars(): Set<string> {
  const result = new Set<string>();
  for (const file of collectSourceFiles()) {
    walkNodes(file.sourceFile, (node) => {
      if (!ts.isPropertyAccessExpression(node)) return;
      const isProcessEnv =
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "process" &&
        node.expression.name.text === "env";
      if (!isProcessEnv) return;
      const key = node.name.text;
      if (!BUILD_CONTROL_VARS.has(key)) result.add(key);
    });
  }
  return result;
}

function envExampleKeys(): Set<string> {
  const content = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
  const keys = new Set<string>();
  for (const line of content.split(/\r?\n/)) {
    const match = /^(?:#\s*)?([A-Z][A-Z0-9_]+)=/.exec(line.trim());
    if (match) keys.add(match[1]);
  }
  return keys;
}

describe("environment variable contract", () => {
  it("documents every runtime env var read by the app in .env.example", () => {
    const source = [...sourceEnvVars()].sort();
    const documented = envExampleKeys();

    expect(source.length).toBeGreaterThan(0);
    for (const key of source) {
      expect(documented, `${key} is read by the app but missing from .env.example`).toContain(
        key,
      );
    }
    for (const key of documented) {
      expect(source, `${key} is documented in .env.example but unused by the app`).toContain(
        key,
      );
    }
  });

  it("keeps only allowlisted variables public and never exposes server secrets", () => {
    const allVars = new Set([...sourceEnvVars(), ...envExampleKeys()]);
    const publicVars = [...allVars].filter((key) => key.startsWith("NEXT_PUBLIC_"));

    expect(new Set(publicVars)).toEqual(PUBLIC_ENV_VARS);
    for (const key of allVars) {
      expect(key).not.toMatch(/SERVICE_ROLE|SECRET_KEY/i);
      expect(key).not.toMatch(/^NEXT_PUBLIC_OPENROUTER/);
    }
  });
});
