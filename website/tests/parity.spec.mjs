import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { compareFrame } from "../swift-compat/pixels.mjs";
const native = (name) => new URL("./native/" + name, import.meta.url);
for (const name of ["sidebar-row", "favorites", "popup-row"])
  test(`Swift → DOM: ${name}`, async ({ page }, info) => {
    await page.goto("/?reference");
    await page.mouse.move(1200, 900);
    const actual = await page.locator(`[data-ref="${name}"]`).screenshot();
    expect(
      await compareFrame(
        info,
        name,
        actual,
        fs.readFileSync(native(name + ".png")),
      ),
    ).toBeNull();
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
