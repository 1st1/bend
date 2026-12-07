import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// Stock Golden Gate restricts Application Support/Firefox on a fresh test
// desktop. Give the automation build its own profile registry. Playwright
// still creates and removes a separate browsing profile for every launch.
export function headlessEngines() {
  const root = path.join(os.tmpdir(), "bend-playwright-firefox");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  return ["chromium", "firefox", "webkit"].map((browserName) => ({
    name: browserName,
    use: {
      browserName,
      headless: true,
      ...(browserName === "firefox"
        ? {
            launchOptions: {
              env: {
                ...process.env,
                MOZ_APP_DATA: path.join(root, "registry"),
                MOZ_LOCAL_APP_DATA: path.join(root, "local"),
              },
            },
          }
        : {}),
    },
  }));
}
