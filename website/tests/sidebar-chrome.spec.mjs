import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { PNG } from "pngjs";
import { frameWorkspace } from "../swift-compat/stage.mjs";
const native = (name) =>
  PNG.sync.read(
    fs.readFileSync(new URL(`./native/${name}.png`, import.meta.url)),
  );
const rgb = (im, x, y) =>
  Array.from(
    im.data.subarray(4 * (y * im.width + x), 4 * (y * im.width + x) + 3),
  );

test("favorite drag retains its tile geometry and regular material", async ({
  page,
}, info) => {
  await page.goto("/");
  const snap = await frameWorkspace(page);
  await page.mouse.move(42, 76);
  await page.mouse.down();
  await page.mouse.move(320, 170, { steps: 4 });
  const lift = page.locator(".favorite-lift");
  await expect(lift).toBeVisible();
  const actual = await snap();
  await page.mouse.up();
  await info.attach("favorite-held", {
    body: actual,
    contentType: "image/png",
  });
  const web = PNG.sync.read(actual),
    swift = native("window-timeline-favorite-lift");
  for (const [x, y] of [
    [605, 340],
    [700, 340],
    [625, 313],
    [585, 305],
  ]) {
    const expected = rgb(swift, x, y);
    expect(
      Math.max(...rgb(web, x, y).map((v, c) => Math.abs(v - expected[c]))),
      `tile at ${x},${y}`,
    ).toBeLessThan(9);
  }
});
test("pinned glyph has the native accent silhouette even off hover", async ({
  page,
}) => {
  await page.goto("/");
  const snap = await frameWorkspace(page);
  const row = page.locator("[data-tab-id=field]");
  await row.locator(".tab-select").click({ modifiers: ["Alt"] });
  await page.mouse.move(400, 420);
  await expect(row.getByRole("button", { name: "Unpin tab" })).toBeVisible();
  function pin(im) {
    const xs = [],
      ys = [];
    for (let y = 342; y < 409; y++)
      for (let x = 419; x < 472; x++) {
        const [r, , b] = rgb(im, x, y);
        if (b - r > 75) {
          xs.push(x);
          ys.push(y);
        }
      }
    expect(xs.length).toBeGreaterThan(100);
    return [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...ys),
      Math.max(...ys),
      xs.length,
    ];
  }
  const a = pin(native("window-pinned")),
    b = pin(PNG.sync.read(await snap({ animations: "disabled" })));
  expect(
    Math.max(...a.slice(0, 4).map((v, i) => Math.abs(v - b[i]))),
  ).toBeLessThanOrEqual(4);
  expect(b[4] / a[4]).toBeGreaterThanOrEqual(0.75);
  expect(b[4] / a[4]).toBeLessThanOrEqual(1.25);
});
test("Golden Gate menu transmits different backings through one continuous panel", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.locator("[data-tab-id=reading]").click({ button: "right" });
  await expect(page.getByRole("menu",{name:"Tab actions"})).toBeVisible();
  await page.addStyleTag({
    content: `body:before{content:"";position:fixed;inset:0;z-index:999;background:linear-gradient(to right,black 60px,white 60px 140px,#ff4548 140px 220px,#474747 220px)}.workspace-menu,.menu-material{left:20px!important;top:3px!important}`,
  });
  await page.mouse.move(360, 250);
  const actual = await page.screenshot({
    clip: { x: 0, y: 0, width: 295, height: 225 },
  });
  await info.attach("menu-material", {
    body: actual,
    contentType: "image/png",
  });
  const web = PNG.sync.read(actual),
    swift = native("context-menu-material");
  // Probe the black, white and red fields. The rightmost edge is in the
  // blur transition, whose kernel differs between browser compositors.
  for (const x of [65, 205, 350]) {
    const expected = rgb(swift, x, 205);
    expect(
      Math.max(...rgb(web, x, 205).map((v, c) => Math.abs(v - expected[c]))),
      `backing x=${x}`,
    ).toBeLessThan(35);
  }
});
