import fs from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { assistantBriefSchema, assistantFeedbackSchema } from "@/lib/assistant/validation";
import {
  createConsultationSchema,
  updateConsultationSchema,
} from "@/lib/consultations/validation";
import { REPO_ROOT } from "./helpers/source-policy";

const openapiText = fs.readFileSync(path.join(REPO_ROOT, "docs/openapi.yaml"), "utf8");
const openapiLines = openapiText.split(/\r?\n/);

function routeFiles(): { path: string; absolutePath: string }[] {
  const results: { path: string; absolutePath: string }[] = [];
  const walk = (directory: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolutePath);
      else if (entry.name === "route.ts") {
        const relative = path
          .relative(path.join(REPO_ROOT, "app/api"), absolutePath)
          .split(path.sep)
          .join("/")
          .replace(/\/?route\.ts$/, "");
        const urlPath = `/${relative
          .split("/")
          .map((segment) => segment.replace(/^\[(.+)\]$/, "{$1}"))
          .join("/")}`.replace(/\/$/, "");
        results.push({ path: urlPath || "/", absolutePath });
      }
    }
  };
  walk(path.join(REPO_ROOT, "app/api"));
  return results;
}

function hTTPMethodsFromFile(absolutePath: string): string[] {
  const content = fs.readFileSync(absolutePath, "utf8");
  const sourceFile = ts.createSourceFile(
    absolutePath,
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const methods: string[] = [];
  for (const statement of sourceFile.statements) {
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.name &&
      /^(GET|POST|PATCH|PUT|DELETE)$/.test(statement.name.text)
    ) {
      const isExported = statement.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
      );
      if (isExported) methods.push(statement.name.text.toLowerCase());
    }
  }
  return methods;
}

function openapiOperations(): string[] {
  const start = openapiLines.findIndex((line) => line === "paths:");
  expect(start).toBeGreaterThanOrEqual(0);
  const operations: string[] = [];
  let currentPath: string | null = null;
  for (let index = start + 1; index < openapiLines.length; index += 1) {
    const line = openapiLines[index];
    if (/^\S/.test(line)) break;
    const pathMatch = /^  (\/[^:]+):\s*$/.exec(line);
    if (pathMatch) {
      currentPath = pathMatch[1];
      continue;
    }
    const methodMatch = /^    (get|post|patch|put|delete):\s*$/.exec(line);
    if (methodMatch && currentPath) {
      operations.push(`${methodMatch[1].toUpperCase()} ${currentPath}`);
    }
  }
  return operations.sort();
}

function operationRoutes(): string[] {
  const operations: string[] = [];
  for (const route of routeFiles()) {
    for (const method of hTTPMethodsFromFile(route.absolutePath)) {
      operations.push(`${method.toUpperCase()} ${route.path}`);
    }
  }
  return operations.sort();
}

function schemaBlock(name: string): string[] {
  const start = openapiLines.findIndex((line) => line === `    ${name}:`);
  expect(start, `OpenAPI schema ${name} missing`).toBeGreaterThanOrEqual(0);
  let end = openapiLines.length;
  for (let index = start + 1; index < openapiLines.length; index += 1) {
    if (/^    [A-Za-z0-9]+:\s*$/.test(openapiLines[index]) || /^\S/.test(openapiLines[index])) {
      end = index;
      break;
    }
  }
  return openapiLines.slice(start + 1, end);
}

function schemaProperties(block: string[]): string[] {
  const propertiesStart = block.findIndex((line) => line === "      properties:");
  expect(propertiesStart, "properties block missing").toBeGreaterThanOrEqual(0);
  const properties: string[] = [];
  for (let index = propertiesStart + 1; index < block.length; index += 1) {
    const line = block[index];
    if (/^      \S/.test(line) && line.trim().length > 0) break;
    const propertyMatch = /^        ([A-Za-z0-9_]+):\s*$/.exec(line);
    if (propertyMatch) properties.push(propertyMatch[1]);
  }
  return properties.sort();
}

function schemaRequired(block: string[]): string[] {
  const joined = block.join("\n");
  const inline = /required:\s*\[([^\]]+)\]/.exec(joined);
  if (inline) {
    return inline[1]
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .sort();
  }
  const start = block.findIndex((line) => /^      required:\s*$/.test(line));
  if (start < 0) return [];
  const required: string[] = [];
  for (let index = start + 1; index < block.length; index += 1) {
    const match = /^        -\s*([A-Za-z0-9_]+)\s*$/.exec(block[index]);
    if (!match) break;
    required.push(match[1]);
  }
  return required.sort();
}

function inlineEnum(block: string[], propertyName: string): string[] {
  for (let index = 0; index < block.length; index += 1) {
    const line = block[index];
    const singleLine = /^\s*enum:\s*\[([^\]]+)\]\s*$/.exec(line);
    if (singleLine) {
      return singleLine[1]
        .split(",")
        .map((value) => value.trim())
        .sort();
    }
    if (/^\s*enum:\s*$/.test(line)) {
      const values: string[] = [];
      for (let itemIndex = index + 1; itemIndex < block.length; itemIndex += 1) {
        const item = /^\s*-\s*([A-Za-z0-9_]+)\s*$/.exec(block[itemIndex]);
        if (!item) break;
        values.push(item[1]);
      }
      return values.sort();
    }
  }
  throw new Error(`enum ${propertyName} missing`);
}

function oneOfPropertyNames(block: string[]): string[] {
  const properties = new Set<string>();
  let insideProperties = false;
  for (const line of block) {
    if (/^\s+properties:\s*$/.test(line)) {
      insideProperties = true;
      continue;
    }
    if (!insideProperties) continue;
    const match = /^\s{12}([A-Za-z0-9_]+):\s*$/.exec(line);
    if (match) {
      properties.add(match[1]);
      continue;
    }
    if (/^\s+- type:\s*object/.test(line) || /^\s{8}\S/.test(line)) {
      insideProperties = false;
    }
  }
  return [...properties].sort();
}

describe("OpenAPI contract matches executable routes and schemas", () => {
  it("documents exactly the HTTP operations exported by app/api route handlers", () => {
    expect(operationRoutes()).toEqual(openapiOperations());
  });

  it("matches consultation request schemas", () => {
    const createBlock = schemaBlock("CreateConsultationInput");
    expect(schemaProperties(createBlock)).toEqual(
      Object.keys(createConsultationSchema.shape).sort(),
    );
    expect(schemaRequired(createBlock)).toEqual(
      Object.keys(createConsultationSchema.shape).sort(),
    );

    const updateBlock = schemaBlock("UpdateConsultationInput");
    expect(oneOfPropertyNames(updateBlock)).toEqual(
      Object.keys(updateConsultationSchema.shape).sort(),
    );
    expect(updateBlock.join("\n")).toContain("required: [localStart, timeZone]");
    expect(updateBlock.join("\n")).toContain("required: [status]");
  });

  it("matches assistant request schemas", () => {
    const briefBlock = schemaBlock("AssistantBriefInput");
    expect(schemaProperties(briefBlock)).toEqual(
      Object.keys(assistantBriefSchema.shape).sort(),
    );
    expect(schemaRequired(briefBlock)).toEqual(["brief"]);

    const feedbackBlock = schemaBlock("AssistantFeedbackInput");
    expect(schemaProperties(feedbackBlock)).toEqual(
      Object.keys(assistantFeedbackSchema.shape).sort(),
    );
    expect(schemaRequired(feedbackBlock)).toEqual(["mode", "rating"]);
  });

  it("keeps status and error code enums aligned with source types", () => {
    const statusBlock = schemaBlock("ConsultationStatus");
    const statusEnum = inlineEnum(statusBlock, "type");
    const databaseTypes = fs.readFileSync(
      path.join(REPO_ROOT, "lib/supabase/database.types.ts"),
      "utf8",
    );
    const databaseStatusMatch =
      /(?:"consultation_status"|consultation_status):\s*((?:"[^"]+"\s*\|?\s*)+);/.exec(
        databaseTypes,
      );
    expect(databaseStatusMatch).not.toBeNull();
    const databaseStatuses = [
      ...databaseStatusMatch![1].matchAll(/"([^"]+)"/g),
    ]
      .map((match) => match[1])
      .sort();
    expect(databaseStatuses).toEqual(statusEnum);

    const errorBlock = schemaBlock("ApiError");
    const errorEnum = inlineEnum(errorBlock, "code");
    const consultationTypes = fs.readFileSync(
      path.join(REPO_ROOT, "lib/consultations/types.ts"),
      "utf8",
    );
    const errorTypeMatch = /export type ApiErrorCode =([\s\S]*?);/.exec(consultationTypes);
    expect(errorTypeMatch).not.toBeNull();
    const sourceErrorCodes = [
      ...errorTypeMatch![1].matchAll(/"([^"]+)"/g),
    ]
      .map((match) => match[1])
      .sort();
    expect(sourceErrorCodes).toEqual(errorEnum);
  });
});
