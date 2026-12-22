import { defineConfig } from "@playwright/test";

const port = Number(process.env.PORT ?? 3200);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: { baseURL: process.env.BASE_URL ?? `http://localhost:${port}`, trace: "retain-on-failure" },
  // Runs against a fresh in-memory database unless BASE_URL points elsewhere.
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `npm run build && DATA_DIR=memory:// PORT=${port} npm start`,
        url: `http://localhost:${port}/api/health`,
        timeout: 240_000,
        reuseExistingServer: false,
      },
});
