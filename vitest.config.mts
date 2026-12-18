import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      // `server-only` is resolved by Next.js' bundler; tests run in plain Node.
      "server-only": fileURLToPath(
        new URL("./tests/helpers/server-only-stub.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    include: [
      "{app,lib,components,tests}/**/*.test.{ts,tsx}",
      "e2e/**/*.spec.ts",
    ],
    exclude: ["e2e/**", "node_modules/**"],
  },
});
