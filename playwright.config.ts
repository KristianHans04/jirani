import { defineConfig } from "@playwright/test";

const production = process.env.JIRANI_PRODUCTION_URL;
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 3,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: production ?? "http://127.0.0.1:8788",
    trace: "retain-on-failure",
  },
  ...(!production && {
    webServer: {
      command: "npm run preview -- --ip 127.0.0.1",
      url: "http://127.0.0.1:8788/api/health",
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
  }),
});
