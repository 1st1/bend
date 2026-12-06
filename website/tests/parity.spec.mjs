import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";
import fs from "node:fs";
import { compareFrame } from "../swift-compat/pixels.mjs";
const native = (name) => new URL("./native/" + name, import.meta.url);
for (const name of ["sidebar-row", "favorites", "popup-row"])
  test(`Swift → DOM: ${name}`, async ({ page }, info) => {
    await page.goto("/?reference");
    await page.mouse.move(1200, 900);
    const actual = await page.locator(`[data-ref="${name}"]`).screenshot();
    expect
      .soft(
        await compareFrame(
          info,
          name,
          actual,
          fs.readFileSync(native(name + ".png")),
        ),
      )
      .toBeNull();
    const ref = PNG.sync.read(fs.readFileSync(native(name + ".png"))),
      web = PNG.sync.read(actual);
    expect([web.width, web.height]).toEqual([ref.width, ref.height]);
    // Compare ink independently of the much larger empty background. A blank row must fail.
    let ink = 0,
      missing = 0,
      extra = 0,
      webInk = 0,
      error = 0;
    const bright = (im, x, y) => im.data[(y * im.width + x) * 4] > 84;
    const near = (im, x, y) => {
      for (let j = Math.max(0, y - 2); j <= Math.min(im.height - 1, y + 2); j++)
        for (
          let i = Math.max(0, x - 2);
          i <= Math.min(im.width - 1, x + 2);
          i++
        )
          if (bright(im, i, j)) return true;
      return false;
    };
    for (let y = 0; y < ref.height; y++)
      for (let x = 0; x < ref.width; x++) {
        const k = (y * ref.width + x) * 4;
        for (let c = 0; c < 3; c++)
          error += Math.abs(web.data[k + c] - ref.data[k + c]);
        if (bright(ref, x, y)) {
          ink++;
          if (!near(web, x, y)) missing++;
        }
        if (bright(web, x, y)) {
          webInk++;
          if (!near(ref, x, y)) extra++;
        }
      }
    await info.attach("react.png", { body: actual, contentType: "image/png" });
    expect(ink).toBeGreaterThan(75);
    expect(webInk).toBeGreaterThan(75);
    expect(error / (3 * ref.width * ref.height)).toBeLessThan(4);
    expect(missing / ink, "missing native ink").toBeLessThan(0.2);
    expect(extra / webInk, "unexpected browser ink").toBeLessThan(0.2);
  });
test("native three-pane frames and shared chrome metrics", async ({ page }) => {
  const m = JSON.parse(fs.readFileSync(native("geometry.json")));
  await page.goto("/?reference");
  const rect = await page.locator("[data-ref=panes]").boundingBox();
  for (const [i, id] of ["a", "b", "c"].entries()) {
    const r = await page.locator(`[data-pane=${id}]`).boundingBox();
    expect([r.x - rect.x, r.y - rect.y, r.width, r.height]).toEqual(m.panes[i]);
  }
  await page.goto("/");
  for (const [sel, height] of [
    [".pane-head", m.headerHeight],
    [".tabrow", m.tabHeight],
  ])
    expect((await page.locator(sel).first().boundingBox()).height).toBe(height);
  expect((await page.locator(".sidebar").boundingBox()).width).toBeCloseTo(
    m.sidebarWidth,
    4,
  );
  expect(
    await page
      .locator(".tablist")
      .evaluate((el) => parseFloat(getComputedStyle(el).rowGap)),
  ).toBe(m.tabSpacing);
});
