import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { collectSourceFiles, REPO_ROOT } from "./helpers/source-policy";

const css = fs.readFileSync(path.join(REPO_ROOT, "app/globals.css"), "utf8");

function parseColorValue(value: string): { r: number; g: number; b: number } | null {
  const hex = value.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

function relativeLuminance(color: { r: number; g: number; b: number }): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function contrastRatio(foreground: string, background: string): number {
  const foregroundColor = parseColorValue(foreground);
  const backgroundColor = parseColorValue(background);
  if (!foregroundColor || !backgroundColor) {
    throw new Error(`Unsupported color pair: ${foreground} on ${background}`);
  }
  const lighter = Math.max(
    relativeLuminance(foregroundColor),
    relativeLuminance(backgroundColor),
  );
  const darker = Math.min(
    relativeLuminance(foregroundColor),
    relativeLuminance(backgroundColor),
  );
  return (lighter + 0.05) / (darker + 0.05);
}

const colors = new Map<string, string>();
for (const match of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/gi)) {
  colors.set(match[1], match[2]);
}

const DEFINED_COLOR_TOKENS = new Set(
  [...css.matchAll(/--color-([a-z0-9-]+):/gi)].map((match) => match[1]),
);

describe("design token guardrails", () => {
  it("parses the token palette from app/globals.css", () => {
    expect(colors.get("background")).toBe("#fff9f1");
    expect(colors.get("foreground")).toBe("#0c3166");
    expect(colors.get("primary")).toBe("#dcff3f");
    expect(colors.get("color-brand-navy")).toBe("#0c3166");
  });

  it.each([
    ["foreground", "background", 4.5],
    ["foreground", "card", 4.5],
    ["muted-foreground", "background", 4.5],
    ["muted-foreground", "card", 4.5],
    ["muted-foreground", "muted", 4.5],
    ["destructive", "background", 4.5],
    ["destructive", "card", 4.5],
    ["color-brand-blue-ink", "card", 4.5],
    ["color-brand-blue-ink", "background", 4.5],
    ["primary-foreground", "primary", 4.5],
    ["color-brand-navy", "color-brand-lime", 4.5],
    ["color-brand-cream", "color-brand-navy", 4.5],
    ["color-status-cancelled", "color-brand-sand", 4.5],
  ])("%s on %s meets %.1f:1 contrast", (foreground, background, minimum) => {
    const foregroundColor = colors.get(foreground);
    const backgroundColor = colors.get(background);
    expect(foregroundColor, `missing foreground token ${foreground}`).toBeDefined();
    expect(backgroundColor, `missing background token ${background}`).toBeDefined();
    expect(contrastRatio(foregroundColor!, backgroundColor!)).toBeGreaterThanOrEqual(
      minimum,
    );
  });

  it("only references defined design color tokens in production class names", () => {
    const tokenClassPattern =
      /\b(?:bg|text|border|ring|from|via|to|fill|stroke)-(brand-[a-z0-9-]+|status-[a-z0-9-]+|background|foreground|card|card-foreground|popover|popover-foreground|primary|primary-foreground|secondary|secondary-foreground|muted|muted-foreground|accent|accent-foreground|destructive|border|input|ring)\b/g;
    const violations: string[] = [];

    for (const file of collectSourceFiles()) {
      for (const match of file.content.matchAll(tokenClassPattern)) {
        const token = match[1];
        if (!DEFINED_COLOR_TOKENS.has(token)) {
          violations.push(`${file.relativePath}: undefined token class "${match[0]}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
