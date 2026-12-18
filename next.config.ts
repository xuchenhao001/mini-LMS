import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app is entirely request-scoped (cookies + per-user Supabase queries).
  // Cache Components is intentionally disabled so authenticated routes are
  // rendered per request without a partial-prerender shell.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
