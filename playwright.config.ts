import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against their own Vite dev server on port 5174 with dummy
 * Google credentials, so Google Drive flows can be exercised with mocks
 * (window.google + intercepted googleapis.com requests).
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: "http://localhost:5174",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    acceptDownloads: true,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "npx vite --port 5174 --strictPort --bypass-lock",
    url: "http://localhost:5174",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      VITE_GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
      VITE_GOOGLE_API_KEY: "test-api-key",
      VITE_GOOGLE_APP_ID: "123456789",
    },
  },
});
