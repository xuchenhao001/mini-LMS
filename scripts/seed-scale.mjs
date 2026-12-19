#!/usr/bin/env node
// Applies scripts/seed-scale.sql to the LOCAL Supabase Postgres container.
// Local-only; never points at a hosted project.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const sqlPath = path.join(scriptDir, "seed-scale.sql");

function run(command, args, input) {
  return spawnSync(command, args, {
    encoding: "utf8",
    input,
    maxBuffer: 20 * 1024 * 1024,
  });
}

const containers = run("docker", [
  "ps",
  "--filter",
  "name=supabase_db_",
  "--format",
  "{{.Names}}",
]);
if (containers.status !== 0) {
  console.error("Docker is unavailable. Start Docker and `pnpm db:start` first.");
  if (containers.stderr) console.error(containers.stderr.trim());
  process.exit(1);
}

const names = String(containers.stdout ?? "")
  .split(/\r?\n/)
  .map((name) => name.trim())
  .filter(Boolean);
const container = names.find((name) => name.includes("mini-lms")) ?? names[0];
if (!container) {
  console.error("No local Supabase database container found. Run `pnpm db:start` first.");
  process.exit(1);
}

const sql = fs.readFileSync(sqlPath, "utf8");
const result = run(
  "docker",
  [
    "exec",
    "-i",
    container,
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
    "-X",
    "-q",
  ],
  sql,
);

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) {
  console.error("Scale fixture failed and its transaction was rolled back. Fix the error and retry.");
  process.exit(result.status ?? 1);
}
console.log("Scale fixture applied to the local database.");
