import { defineConfig } from "vitest/config";

// Unit tests only (pure modules). End-to-end tests run with Playwright.
export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
