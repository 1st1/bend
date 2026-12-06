import { defineConfig } from "@playwright/test";
import base from "./playwright.config.mjs";
import { headlessEngines } from "./scripts/headless-engines.mjs";

export default defineConfig({
  testDir: "./compat",
  outputDir: "./test-results/engines",
  reporter: "list",
  webServer: base.webServer,
  use: { baseURL: base.use.baseURL, viewport: { width: 1280, height: 900 } },
  projects: headlessEngines(),
});
