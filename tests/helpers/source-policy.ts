import fs from "node:fs";
import path from "node:path";

import ts from "typescript";

export const REPO_ROOT = process.cwd();

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx"]);

export type SourceFile = {
  relativePath: string;
  absolutePath: string;
  content: string;
  sourceFile: ts.SourceFile;
};

function walk(directory: string, files: string[] = []): string[] {
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".next")) {
        continue;
      }
      walk(absolutePath, files);
    } else if (entry.isFile()) {
      files.push(absolutePath);
    }
  }
  return files;
}

function isProductionSource(relativePath: string): boolean {
  const normalized = relativePath.split(path.sep).join("/");
  if (!SOURCE_EXTENSIONS.has(path.extname(normalized))) return false;
  if (normalized.includes(".test.") || normalized.includes(".spec.")) return false;
  if (normalized.endsWith("lib/supabase/database.types.ts")) return false;
  return true;
}

export function collectSourceFiles(
  roots: string[] = ["app", "components", "lib"],
): SourceFile[] {
  return roots
    .flatMap((root) => walk(path.join(REPO_ROOT, root)))
    .map((absolutePath) => {
      const relativePath = path
        .relative(REPO_ROOT, absolutePath)
        .split(path.sep)
        .join("/");
      return { absolutePath, relativePath };
    })
    .filter(({ relativePath }) => isProductionSource(relativePath))
    .map(({ absolutePath, relativePath }) => {
      const content = fs.readFileSync(absolutePath, "utf8");
      const kind = relativePath.endsWith(".tsx")
        ? ts.ScriptKind.TSX
        : ts.ScriptKind.TS;
      const sourceFile = ts.createSourceFile(
        relativePath,
        content,
        ts.ScriptTarget.Latest,
        true,
        kind,
      );
      return { relativePath, absolutePath, content, sourceFile };
    });
}

export function walkNodes(
  sourceFile: ts.SourceFile,
  visit: (node: ts.Node) => void,
): void {
  const recurse = (node: ts.Node) => {
    visit(node);
    ts.forEachChild(node, recurse);
  };
  recurse(sourceFile);
}

export function hasDirective(sourceFile: ts.SourceFile, directive: string): boolean {
  for (const statement of sourceFile.statements) {
    if (
      ts.isExpressionStatement(statement) &&
      ts.isStringLiteral(statement.expression) &&
      statement.expression.text === directive
    ) {
      return true;
    }
  }
  return false;
}

export type ImportReference = {
  specifier: string;
  line: number;
  typeOnly: boolean;
};

export function collectImports(sourceFile: ts.SourceFile): ImportReference[] {
  const imports: ImportReference[] = [];

  for (const statement of sourceFile.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const line =
        sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile))
          .line + 1;
      imports.push({
        specifier: statement.moduleSpecifier.text,
        line,
        typeOnly: statement.importClause?.isTypeOnly ?? false,
      });
    }
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const line =
        sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile))
          .line + 1;
      imports.push({
        specifier: statement.moduleSpecifier.text,
        line,
        typeOnly: statement.isTypeOnly,
      });
    }
  }

  walkNodes(sourceFile, (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require" &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      const line =
        sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          .line + 1;
      imports.push({
        specifier: node.arguments[0].text,
        line,
        typeOnly: false,
      });
    }
  });

  return imports;
}

export function lineOf(sourceFile: ts.SourceFile, node: ts.Node): number {
  return (
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
  );
}
