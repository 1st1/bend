import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";
test("a wheel gesture stays in the pane when the reading list reaches its boundary", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  // Give escaped wheel deltas a real scrollable ancestor and a control gutter.
  await page.addStyleTag({ content: `
    .browser {height:400px}
    .canvas-scroll {overflow:auto;padding-right:30px}
    .canvas-scroll::after {content:"";display:block;height:600px}
  ` });
  const canvas = page.locator(".canvas-scroll");
  const sheet = page.frameLocator(".sample-webview").locator("html");
  await page.locator("iframe.sample-webview").hover();
  await page.mouse.wheel(0, 160);
  await expect.poll(() => sheet.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await sheet.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.mouse.wheel(0, 300);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await canvas.evaluate(el => el.scrollTop)).toBe(0);
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => canvas.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
});
test("scrolling page colors pass beneath the stationary glass toolbar", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.addStyleTag({ content: ".browser{height:400px;width:1000px}" });
  await page.locator(".tab-select").filter({ hasText: "Reading list" }).click();
  const sheet = page.frameLocator(".sample-webview").locator("html");
  await expect(sheet.getByRole("heading")).toBeVisible();
  const header = page.locator(".pane-head");
  await header.scrollIntoViewIfNeeded();
  const bounds = await header.boundingBox();
  const rail = page.locator(".pane-scroll-rail");
  await expect(rail).toBeVisible();
  expect((await rail.boundingBox()).y).toBeCloseTo(bounds.y + bounds.height, 1);
  const sample = async () => {
    const image = PNG.sync.read(await header.screenshot());
    // Sample the unoccupied middle of the header, away from icons and text.
    return image.data[
      4 *
        (Math.floor(image.height / 2) * image.width +
          Math.floor(image.width / 2))
    ];
  };
  const before = await sample();
  expect(
    await sheet.evaluate((el) => {
      el.scrollTop = 160;
      return el.scrollTop;
    }),
  ).toBeGreaterThan(40);
  await expect.poll(sample).toBeGreaterThan(before + 15);
  await expect
    .poll(() => rail.evaluate((el) => el.scrollTop))
    .toBe(await sheet.evaluate((el) => el.scrollTop));
  await rail.evaluate((el) => (el.scrollTop = 75));
  await expect.poll(() => sheet.evaluate((el) => el.scrollTop)).toBe(75);
  expect(await header.boundingBox()).toEqual(bounds);
  await page.screenshot({
    path: info.outputPath("scrolled-corner.png"),
    clip: {
      x: bounds.x + bounds.width - 85,
      y: bounds.y - 12,
      width: 98,
      height: 72,
    },
  });
  // A separately rounded toolbar can expose a sliver of the bright page
  // inside the pane's continuous clip. Neither corner should be brighter
  // than the brightest pixel of the unobstructed header rim on the same row.
  await sheet.evaluate((el) => {
    el.ownerDocument.body.style.background = "white";
    for (const child of el.ownerDocument.body.children)
      child.style.visibility = "hidden";
  });
  await page.addStyleTag({
    content:
      ".stage{position:fixed;inset:0 auto auto 0;padding:20px;z-index:10}.browser{background:#333!important}",
  });
  const shot = PNG.sync.read(await header.screenshot());
  const red = (x, y) => shot.data[4 * (y * shot.width + x)];
  const radius = Math.ceil((12 * shot.width) / bounds.width);
  let excess = 0;
  for (let y = 0; y < radius; y++) {
    const rim = Math.max(
      ...Array.from({ length: radius }, (_, x) =>
        red(Math.floor(shot.width / 2) + x, y),
      ),
    );
    for (let x = 0; x < radius; x++)
      excess = Math.max(
        excess,
        red(x, y) - rim,
        red(shot.width - 1 - x, y) - rim,
      );
  }
  expect(
    excess,
    "bright content leaking around the header corners",
  ).toBeLessThanOrEqual(8);
});
