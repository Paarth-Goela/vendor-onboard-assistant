import { defineConfig, devices } from "@playwright/test";

/** Screen tests. They use the real database, so each one starts with a reset. Run: npm run test:e2e */
// Set BASE_URL to test the online app instead, for example: BASE_URL=https://your-app.vercel.app npm run test:e2e
const online = process.env.BASE_URL;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 90_000 },
  reporter: [["list"]],
  use: { baseURL: online ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: online ? undefined : { command: "npm run dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
