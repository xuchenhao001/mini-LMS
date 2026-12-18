import ts from "typescript";
import { describe, expect, it } from "vitest";

import {
  collectImports,
  collectSourceFiles,
  hasDirective,
  lineOf,
  walkNodes,
} from "./helpers/source-policy";

const files = collectSourceFiles();

const SERVER_ONLY_MODULES = [
  "@/lib/supabase/server",
  "@/lib/supabase/proxy",
  "@/lib/api/session",
  "@/lib/auth/session",
  "@/lib/assistant/openrouter",
  "@/lib/assistant/retrieval",
  "@/lib/scheduling/server",
];

describe("architecture guardrails", () => {
  it("never parses wall-clock strings with new Date() outside the scheduling module", () => {
    const violations: string[] = [];

    for (const file of files) {
      walkNodes(file.sourceFile, (node) => {
        if (
          ts.isNewExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === "Date" &&
          node.arguments?.length === 1 &&
          ts.isStringLiteralLike(node.arguments[0]) &&
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(node.arguments[0].text)
        ) {
          violations.push(`${file.relativePath}:${lineOf(file.sourceFile, node)}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it("never uses native datetime-local inputs", () => {
    const violations: string[] = [];

    for (const file of files) {
      if (file.relativePath === "lib/scheduling/zoned.ts") continue;

      walkNodes(file.sourceFile, (node) => {
        if (
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          node.text === "datetime-local"
        ) {
          violations.push(`${file.relativePath}:${lineOf(file.sourceFile, node)}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it("contains use server directives to the authentication actions module", () => {
    const violations: string[] = [];

    for (const file of files) {
      if (hasDirective(file.sourceFile, "use server") && file.relativePath !== "lib/auth/actions.ts") {
        violations.push(file.relativePath);
      }
    }

    expect(violations).toEqual([]);
  });

  it("only imports Radix primitives from components/ui", () => {
    const violations: string[] = [];

    for (const file of files) {
      const imports = collectImports(file.sourceFile);
      for (const reference of imports) {
        const isRadix =
          reference.specifier === "radix-ui" ||
          reference.specifier.startsWith("@radix-ui/");
        if (isRadix && !file.relativePath.startsWith("components/ui/")) {
          violations.push(
            `${file.relativePath}:${reference.line} imports ${reference.specifier}`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps server-only modules and env secrets out of client components", () => {
    const violations: string[] = [];

    for (const file of files) {
      if (!hasDirective(file.sourceFile, "use client")) continue;

      for (const reference of collectImports(file.sourceFile)) {
        if (
          SERVER_ONLY_MODULES.some(
            (moduleName) =>
              reference.specifier === moduleName ||
              reference.specifier.startsWith(`${moduleName}/`),
          ) ||
          reference.specifier === "@supabase/supabase-js" ||
          reference.specifier === "@supabase/ssr" ||
          reference.specifier.startsWith("server-only")
        ) {
          violations.push(
            `${file.relativePath}:${reference.line} imports ${reference.specifier}`,
          );
        }
      }

      walkNodes(file.sourceFile, (node) => {
        if (
          ts.isPropertyAccessExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === "process" &&
          node.expression.name.text === "env"
        ) {
          violations.push(
            `${file.relativePath}:${lineOf(file.sourceFile, node)} reads process.env.${node.name.text}`,
          );
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it("keeps raw color literals out of production TS/TSX except the metadata theme color", () => {
    const violations: string[] = [];
    const allowed = new Set(["app/layout.tsx:#fff9f1"]);

    for (const file of files) {
      walkNodes(file.sourceFile, (node) => {
        const literal = ts.isStringLiteral(node)
          ? node.text
          : ts.isNoSubstitutionTemplateLiteral(node)
            ? node.text
            : null;
        if (!literal) return;

        for (const match of literal.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
          const key = `${file.relativePath}:${match[0].toLowerCase()}`;
          if (!allowed.has(key)) {
            violations.push(
              `${file.relativePath}:${lineOf(file.sourceFile, node)} contains ${match[0]}`,
            );
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it("never exposes server secrets through NEXT_PUBLIC variables", () => {
    const violations: string[] = [];

    for (const file of files) {
      walkNodes(file.sourceFile, (node) => {
        if (
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          /^NEXT_PUBLIC_(?:OPENROUTER|SUPABASE_SERVICE|SERVICE_ROLE)/i.test(node.text)
        ) {
          violations.push(`${file.relativePath}:${lineOf(file.sourceFile, node)}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
