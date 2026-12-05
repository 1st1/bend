import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";

test("window bevel changes real pixels at the edge, without repainting a full-window canvas", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const put = CanvasRenderingContext2D.prototype.putImageData;
    window.edgeWrites = 0;
    CanvasRenderingContext2D.prototype.putImageData = function (...args) {
      if (this.canvas.classList.contains("lens-edge")) window.edgeWrites++;
      return put.apply(this, args);
    };
  });
  await page.goto("/");
  const window = page.locator(".browser");
  const tile = page.locator(".lens-edge").first();
  await window.scrollIntoViewIfNeeded();
  await expect.poll(() => tile.evaluate((el) => el.width)).toBeGreaterThan(0);
  const { width, height } = await window.boundingBox();
  const area = await page
    .locator(".lens-edge")
    .evaluateAll((els) => els.reduce((n, el) => n + el.width * el.height, 0));
  expect(area).toBeLessThan(0.18 * width * height);
  await page.mouse.move(0, 0);
  const enabled = PNG.sync.read(await window.screenshot());
  const override = await page.addStyleTag({
    content: ".lens-edge{visibility:hidden}",
  });
  const plain = PNG.sync.read(await window.screenshot());
  let changed = 0;
  // Use the sidebar side: the window's material is visible there.
  for (let y = 32; y < plain.height - 32; y++)
    for (let x = 1; x < 12; x++) {
      const i = (y * plain.width + x) * 4;
      if (
        Math.abs(plain.data[i] - enabled.data[i]) +
          Math.abs(plain.data[i + 1] - enabled.data[i + 1]) +
          Math.abs(plain.data[i + 2] - enabled.data[i + 2]) >=
        3
      )
        changed++;
    }
  expect(changed).toBeGreaterThan(30);
  await override.evaluate((el) => el.remove());
  // Tab selection re-renders the workspace but doesn't change the desktop.
  const writes = await page.evaluate(() => window.edgeWrites);
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(
    page.frameLocator(".sample-webview").getByRole("heading"),
  ).toBeVisible();
  expect(await page.evaluate(() => window.edgeWrites)).toBe(writes);
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect
    .poll(async () =>
      Math.abs(
        (await tile.evaluate((el) => el.width)) -
          (await window.boundingBox()).width,
      ),
    )
    .toBeLessThan(1);
  await page.getByRole("button", { name: "Opaque chrome" }).click();
  await expect(tile).toHaveCount(0);
  await page.getByRole("button", { name: "Opaque chrome" }).click();
  await expect.poll(() => tile.evaluate((el) => el.width)).toBeGreaterThan(0);
});

test("reduced transparency skips optical sampling", async ({ page }) => {
  await page.addInitScript(() => {
    const match = window.matchMedia.bind(window);
    window.matchMedia = (q) =>
      match(q === "(prefers-reduced-transparency: reduce)" ? "all" : q);
    const get = CanvasRenderingContext2D.prototype.getImageData;
    window.readbacks = 0;
    CanvasRenderingContext2D.prototype.getImageData = function (...args) {
      window.readbacks++;
      return get.apply(this, args);
    };
  });
  await page.goto("/");
  await page.locator(".browser").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(
    page.frameLocator(".sample-webview").getByRole("heading"),
  ).toBeVisible();
  expect(await page.evaluate(() => window.readbacks)).toBe(0);
});

test("denied canvas readback leaves wallpaper and workspace usable", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript(() => {
    CanvasRenderingContext2D.prototype.getImageData = function () {
      throw new DOMException("Readback disabled", "SecurityError");
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(
    page.frameLocator(".sample-webview").getByRole("heading"),
  ).toBeVisible();
  expect(
    await page
      .locator(".stage-grain")
      .evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain("golden-gate.jpg");
  expect(
    await page
      .locator(".lens-edge")
      .first()
      .evaluate((el) => el.width),
  ).toBe(0);
  expect(errors).toEqual([]);
});
