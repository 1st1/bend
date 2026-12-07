import { defineConfig } from "@playwright/test";
export default defineConfig({
  reporter: "list",
  testMatch: [
    "**/tour.spec.mjs",
    "**/desktop.spec.mjs",
    "**/scrolling.spec.mjs",
    "**/motion.spec.mjs",
  ],
  testDir: "./tests",
  use: {
    baseURL: "http://127.0.0.1:4174",
    channel: process.env.BEND_BROWSER_CHANNEL || "chrome",
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 2,
  },
  webServer: {
    command: "npm run dev -- --port 4174 --strictPort",
    url: "http://127.0.0.1:4174",
    reuseExistingServer: !process.env.CI,
  },
});
