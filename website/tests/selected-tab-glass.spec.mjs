import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";

test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });

test("active Reading list rim follows the native Retina highlight profile", async ({
  page,
}, info) => {
  await page.goto("/");
  // Align to the native backing pixel grid (locator screenshots otherwise
  // round fractional CSS bounds outwards and include an extra scanline).
  await page.addStyleTag({
    content:
      ".stage{position:fixed;inset:0 auto auto 0;width:1120px;padding:60px;z-index:10}.browser{height:620px}.sidebar>.favorite-grid{margin-top:4px}",
  });
  await page.bringToFront();
  await page.locator(".tab-select").filter({ hasText: "Reading list" }).click();
  await page.locator(".browser").focus();
  await expect(page.locator(".browser")).toHaveAttribute("data-key", "true");
  await expect(page.locator(".window-optics")).toHaveAttribute(
    "data-renderer",
    "webgl",
  );
  await page.mouse.move(0, 0);
  const tab = page.locator(".tabrow.selected");
  const image = () => tab.screenshot({ animations: "disabled" });
  const wallpaper = await image();
  await info.attach("reading-list-glass", {
    body: wallpaper,
    contentType: "image/png",
  });
  // A frosted backing cannot deliver sharp cables to the second glass layer.
  // Look at every highlight pixel, not an average over the much larger body.
  const hide = await page.addStyleTag({
    content: ".window-optics {visibility:hidden!important}",
  });
  const base = PNG.sync.read(await image()),
    glass = PNG.sync.read(wallpaper);
  let worst = 0;
  for (let y = 0; y < glass.height; y++) {
    if (y >= 6 && y < glass.height - 6) continue;
    for (let x = 34; x < glass.width - 34; x++)
      for (let c = 0; c < 3; c++) {
        const i = 4 * (y * glass.width + x) + c;
        worst = Math.max(worst, Math.abs(base.data[i] - glass.data[i]));
      }
  }
  expect(worst, "desktop detail leaking through tab rim").toBeLessThanOrEqual(
    5,
  );
  await hide.evaluate((el) => el.remove());
  // CleanShot of active native Bend (09:38:33): backing just above the tab
  // at x=200 is #433734. Sample both ends of that column starting at y=1518.
  await page.addStyleTag({
    content: ".browser { background:rgb(67,55,52)!important }",
  });
  const shot = PNG.sync.read(await image());
  expect(shot.height).toBe(68);
  const samples = [
    [0, 162, 141, 132],
    [1, 131, 113, 107],
    [2, 105, 90, 86],
    [4, 99, 85, 81],
    [8, 95, 80, 77],
    [15, 90, 77, 73],
    [55, 90, 76, 74],
    [62, 94, 80, 77],
    [65, 101, 86, 84],
    [66, 126, 108, 106],
    [67, 153, 134, 130],
  ];
  let sum = 0;
  for (const [y, ...expected] of samples)
    for (let c = 0; c < 3; c++) {
      const error = Math.abs(
        shot.data[4 * (y * shot.width + 310) + c] - expected[c],
      );
      expect(error, `native rim y=${y}, channel=${c}`).toBeLessThanOrEqual(10);
      sum += error;
    }
  expect(sum / (3 * samples.length)).toBeLessThan(4);
});
