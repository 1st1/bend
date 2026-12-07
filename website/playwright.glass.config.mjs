import { defineConfig } from "@playwright/test";
import base from "./playwright.config.mjs";
import { headlessEngines } from "./tests/headless-engines.mjs";

export default defineConfig({
  testDir: "./tests/compat",
  outputDir: "./test-results/engines",
  reporter: "list",
  webServer: base.webServer,
  use: { baseURL: base.use.baseURL, viewport: { width: 1280, height: 900 } },
  projects: headlessEngines(),
});
