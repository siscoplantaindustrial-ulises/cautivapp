import type { NextConfig } from "next";
import { EnvError, validateEnv } from "./lib/env";

// Fail `next dev`, `next build` and `next start` early with a clear message (docs/entornos.md).
try {
  validateEnv(process.env);
} catch (error) {
  if (error instanceof EnvError) {
    console.error(`\n${error.message}\n`);
    process.exit(1);
  }
  throw error;
}

const nextConfig: NextConfig = {
  // Dev only: phones on the local network reach `next dev` by IP (e.g. 192.168.0.61) to test
  // the table QR (mesas-y-sesiones). Ignored by `next build` / `next start`.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
