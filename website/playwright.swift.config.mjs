import { defineConfig } from "@playwright/test";
import base from "./playwright.config.mjs";
import { headlessEngines } from "./tests/headless-engines.mjs";
export default defineConfig({
  ...base,
  use: {
    baseURL: base.use.baseURL,
    deviceScaleFactor: 2,
    viewport: base.use.viewport,
    headless: true,
  },
  projects: headlessEngines(),
  workers: 1,
  testDir: "./tests/swift-compat",
  testMatch: "**/*.spec.mjs",
  outputDir: "tests/swift-compat/results",
  reporter: [
    ["list"],
    ["html", { outputFolder: "tests/swift-compat/report", open: "never" }],
    ["./tests/swift-compat/gesture-gallery.mjs"],
  ],
});
