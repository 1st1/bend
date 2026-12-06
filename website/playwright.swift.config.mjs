import { defineConfig } from "@playwright/test";
import base from "./playwright.config.mjs";
import { headlessEngines } from "./scripts/headless-engines.mjs";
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
  testMatch: [
    "**/parity.spec.mjs",
    "**/window-parity.spec.mjs",
    "**/selected-tab-glass.spec.mjs",
    "**/timeline.spec.mjs",
    "**/pane-lens.spec.mjs",
    "**/player-visual.spec.mjs",
    "**/sidebar-chrome.spec.mjs",
  ],
  outputDir: "swift-compat/results",
  reporter: [
    ["list"],
    ["html", { outputFolder: "swift-compat/report", open: "never" }],
    ["./scripts/gesture-gallery.mjs"],
  ],
});
