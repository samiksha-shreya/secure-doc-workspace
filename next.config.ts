import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These load WASM / CommonJS at runtime and must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "mammoth", "happy-dom"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
