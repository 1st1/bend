import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";

async function visibleWindow(page) {
  await page.goto("/");
  const win = page.locator(".browser");
  await win.scrollIntoViewIfNeeded();
  return win;
}

test("texture lens shades bounded regions and redraws only when geometry changes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.GLpaint = [];
    const draw = WebGLRenderingContext.prototype.drawArrays;
    WebGLRenderingContext.prototype.drawArrays = function (...args) {
      if (this.canvas.classList.contains("window-optics"))
        window.GLpaint.push(Array.from(this.getParameter(this.SCISSOR_BOX)));
      return draw.apply(this, args);
    };
  });
  const win = await visibleWindow(page),
    lens = win.locator(".window-optics");
  await expect(lens).toHaveAttribute("data-renderer", "webgl");
  const budget = await lens.evaluate((el) => ({
    area: el.width * el.height,
    shaded: window.GLpaint.slice(-5).reduce((n, [, , w, h]) => n + w * h, 0),
    draws: window.GLpaint.length,
  }));
  expect(budget.area).toBeLessThanOrEqual(1503000);
  expect(budget.shaded).toBeGreaterThan(0);
  expect(budget.shaded).toBeLessThan(budget.area * 0.18);
  await page.mouse.move(0, 0);
  const enabled = PNG.sync.read(await win.screenshot());
  const override = await page.addStyleTag({
    content: ".window-optics{display:none}",
  });
  const plain = PNG.sync.read(await win.screenshot());
  let changed = 0;
  for (let y = 32; y < plain.height - 32; y++)
    for (let x = 1; x < 12; x++) {
      const i = (y * plain.width + x) * 4;
      if (
        Math.abs(plain.data[i] - enabled.data[i]) +
          Math.abs(plain.data[i + 1] - enabled.data[i + 1]) +
          Math.abs(plain.data[i + 2] - enabled.data[i + 2]) >=
        5
      )
        changed++;
    }
  expect(changed).toBeGreaterThan(30);
  await override.evaluate((el) => el.remove());
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(
    page.frameLocator(".sample-webview").getByRole("heading"),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.GLpaint.length))
    .toBeGreaterThan(budget.draws);
  const switched = await page.evaluate(() => window.GLpaint.length);
  // More UI interaction over unchanged surfaces must not start a frame loop.
  await win.focus();
  await win.screenshot();
  expect(await page.evaluate(() => window.GLpaint.length)).toBe(switched);
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect
    .poll(() => page.evaluate(() => window.GLpaint.length))
    .toBeGreaterThan(switched);
  await page.getByRole("button", { name: "Opaque chrome" }).click();
  await expect(lens).toHaveCount(0);
  await page.getByRole("button", { name: "Opaque chrome" }).click();
  await expect(lens).toHaveAttribute("data-renderer", "webgl");
});

test("losing and restoring the GPU context preserves live tabs", async ({
  page,
}) => {
  const win = await visibleWindow(page),
    lens = win.locator(".window-optics");
  await expect(lens).toHaveAttribute("data-renderer", "webgl");
  const available = await lens.evaluate((el) => {
    window.contextLoss = el
      .getContext("webgl")
      .getExtension("WEBGL_lose_context");
    if (window.contextLoss) window.contextLoss.loseContext();
    return !!window.contextLoss;
  });
  test.skip(!available, "This driver has no context-loss testing extension.");
  await expect(lens).not.toHaveAttribute("data-renderer", "webgl");
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(
    page.frameLocator(".sample-webview").getByRole("heading"),
  ).toBeVisible();
  await page.evaluate(() => window.contextLoss.restoreContext());
  await expect(lens).toHaveAttribute("data-renderer", "webgl");
});

test("focusing the window does not paint a second corner outline", async ({
  page,
}) => {
  const win = await visibleWindow(page);
  await expect(win.locator(".window-optics")).toHaveAttribute(
    "data-renderer",
    "webgl",
  );
  const rect = await win.boundingBox();
  const clip = {
    x: Math.ceil(rect.x),
    y: Math.ceil(rect.y),
    width: 42,
    height: 17,
  };
  const before = PNG.sync.read(await page.screenshot({ clip }));
  await win.focus();
  const after = PNG.sync.read(await page.screenshot({ clip }));
  expect(after.data.equals(before.data)).toBe(true);
});

test("flat warm wallpaper does not acquire a painted window or tab border", async ({
  page,
}) => {
  const sky = new PNG({ width: 8, height: 8 });
  for (let i = 0; i < sky.data.length; i += 4)
    sky.data.set([231, 173, 128, 255], i);
  await page.route("**/golden-gate.jpg", (route) =>
    route.fulfill({ contentType: "image/png", body: PNG.sync.write(sky) }),
  );
  const win = await visibleWindow(page);
  await win.focus();
  await expect(win.locator(".window-optics")).toHaveAttribute(
    "data-renderer",
    "webgl",
  );
  const selected = await win.locator(".tabrow.selected").boundingBox(),
    frame = await win.boundingBox();
  const on = PNG.sync.read(await win.screenshot());
  await page.addStyleTag({
    content: ".window-optics{visibility:hidden!important}",
  });
  const off = PNG.sync.read(await win.screenshot());
  const gain = (x, y) => {
    const i = 4 * (y * on.width + x);
    return Math.max(
      ...[0, 1, 2].map((c) => Math.abs(on.data[i + c] - off.data[i + c])),
    );
  };
  for (const [name, x, y, w, h] of [
    ["window corner", 0, 0, 100, 22],
    [
      "selected tab",
      Math.round(selected.x - frame.x),
      Math.round(selected.y - frame.y),
      Math.floor(selected.width),
      Math.floor(selected.height),
    ],
  ]) {
    let worst = 0;
    for (let j = y; j < y + h; j++)
      for (let k = x; k < x + w; k++) worst = Math.max(worst, gain(k, j));
    expect(worst, name).toBeLessThanOrEqual(6);
  }
});

test("a monochrome texture separates into colors at the refracting bevel", async ({
  page,
}) => {
  const stripes = new PNG({ width: 512, height: 256 });
  for (let y = 0; y < stripes.height; y++)
    for (let x = 0; x < stripes.width; x++) {
      const i = 4 * (y * stripes.width + x),
        value = x % 8 < 4 ? 245 : 10;
      stripes.data[i] = stripes.data[i + 1] = stripes.data[i + 2] = value;
      stripes.data[i + 3] = 255;
    }
  await page.route("**/golden-gate.jpg", (route) =>
    route.fulfill({ contentType: "image/png", body: PNG.sync.write(stripes) }),
  );
  const win = await visibleWindow(page);
  await expect(win.locator(".window-optics")).toHaveAttribute(
    "data-renderer",
    "webgl",
  );
  // Isolate transmitted light; a desaturated offset or CSS blur alone cannot
  // produce red/blue separation from this neutral input and neutral backing.
  await page.addStyleTag({
    content:
      ".browser{background:#222!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}",
  });
  const shot = PNG.sync.read(await win.screenshot());
  let spectral = 0;
  for (let y = 240; y < shot.height - 32; y++)
    for (let x = 1; x < 12; x++) {
      const i = 4 * (y * shot.width + x);
      if (Math.abs(shot.data[i] - shot.data[i + 2]) > 12) spectral++;
    }
  expect(spectral).toBeGreaterThan(40);
});

for (const mode of ["reduced transparency", "no WebGL"])
  test(`${mode} keeps the workspace usable`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript((mode) => {
      window.glRequests = 0;
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type === "webgl") {
          window.glRequests++;
          return null;
        }
        return get.call(this, type, ...args);
      };
      const match = window.matchMedia.bind(window);
      if (mode === "reduced transparency")
        window.matchMedia = (q) =>
          match(q === "(prefers-reduced-transparency: reduce)" ? "all" : q);
    }, mode);
    const win = await visibleWindow(page);
    await page
      .getByRole("button", { name: "Reading list", exact: true })
      .click();
    await expect(
      page.frameLocator(".sample-webview").getByRole("heading"),
    ).toBeVisible();
    if (mode === "no WebGL")
      await expect
        .poll(() => page.evaluate(() => window.glRequests))
        .toBeGreaterThan(0);
    else expect(await page.evaluate(() => window.glRequests)).toBe(0);
    await expect(win.locator(".window-optics")).not.toHaveAttribute(
      "data-renderer",
      "webgl",
    );
    expect(errors).toEqual([]);
  });
