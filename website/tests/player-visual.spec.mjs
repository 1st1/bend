import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";
import fs from "node:fs";
import { frameWorkspace } from "../swift-compat/stage.mjs";

test("paused mini-player matches the native card, title, timeline and transport", async ({
  page,
}, info) => {
  await page.goto("/");
  const snap = await frameWorkspace(page);
  await page
    .getByRole("button", { name: "Screening room", exact: true })
    .click();
  await page.getByLabel("Play film").click();
  await page.getByLabel("Pause film").click();
  await page.locator(".tab-select").filter({ hasText: "New tab" }).click();
  await page.mouse.move(400, 420);
  const native = PNG.sync.read(
    fs.readFileSync(new URL("./native/window-player.png", import.meta.url)),
  );
  const web = PNG.sync.read(await snap());
  for (const [name, im] of [
    ["native", native],
    ["web", web],
  ]) {
    const crop = new PNG({ width: 500, height: 292 });
    PNG.bitblt(im, crop, 0, 948, 500, 292, 0, 0);
    await info.attach(name, {
      body: PNG.sync.write(crop),
      contentType: "image/png",
    });
  }
  // Check ink positions per control, not an average dominated by the card's
  // flat background. Bounds are in physical pixels in the native 2× capture.
  for (const [label, x, y, w, h] of [
    ["title", 65, 978, 130, 57],
    ["artist", 70, 1050, 350, 50],
    ["time", 27, 1121, 60, 40],
    ["play", 241, 1160, 38, 45],
  ]) {
    function bounds(im) {
      const xs = [],
        ys = [];
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++)
          if (
            im.data[4 * (j * im.width + i) + 1] >
            (label === "play" || label === "time" ? 80 : 110)
          ) {
            xs.push(i);
            ys.push(j);
          }
      expect(xs.length, label).toBeGreaterThan(10);
      return [
        Math.min(...xs),
        Math.min(...ys),
        Math.max(...xs),
        Math.max(...ys),
      ];
    }
    const a = bounds(native),
      b = bounds(web);
    expect(
      Math.max(...b.map((v, i) => Math.abs(v - a[i]))),
      label + " silhouette (device pixels)",
    ).toBeLessThanOrEqual(8);
  }
});

test("inline video fits the card with native overlay sizes", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Experiments" }).click();
  await page.getByRole("button", { name: /04 Mini-player/ }).click();
  const card = page.getByRole("region", { name: "Now playing" });
  await card.hover();
  const box = await card.boundingBox(),
    screen = await card.locator("video").boundingBox();
  expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
  expect(screen.height).toBeCloseTo(box.height, 0);
  for (const [selector, size] of [
    ["header", 40],
    [".transport button:first-child", 34],
    [".transport button:nth-child(2)", 46],
    [".timebar", 22],
  ]) {
    expect(
      (await card.locator(selector).boundingBox()).height,
      selector,
    ).toBeCloseTo(size, 0);
  }
  await info.attach("inline-paused-hover", {
    body: await card.screenshot(),
    contentType: "image/png",
  });
  const video = card.locator("video");
  await video.evaluate(async (v) => {
    await v.play();
    v.pause();
    v.currentTime = v.duration / 2;
  });
  const slider = card.getByRole("slider", { name: "Playback position" });
  await expect.poll(() => slider.inputValue().then(Number)).toBeGreaterThan(2);
  const track = PNG.sync.read(await slider.screenshot());
  const x = Math.floor(track.width / 4),
    y = Math.floor(track.height / 2);
  const rgb = (x, y) =>
    Array.from(
      track.data.subarray(
        4 * (y * track.width + x),
        4 * (y * track.width + x) + 3,
      ),
    );
  const fill = rgb(x, y);
  expect(Math.min(...fill), "light progress fill").toBeGreaterThan(195);
  expect(
    Math.max(...fill) - Math.min(...fill),
    "neutral, not accent blue",
  ).toBeLessThan(20);
  expect(
    Math.max(...rgb(x, y - 6)),
    "track stays four points tall at 2×",
  ).toBeLessThan(Math.min(...fill) - 30);
  await card.getByRole("button", { name: "Video options" }).click();
  const menu = page.getByRole("menu", { name: "Video options" });
  await expect(menu.getByRole("menuitem")).toHaveCount(2);
  await expect(menu.locator("svg")).toHaveCount(0);
  await info.attach("video-options", {
    body: await menu.screenshot(),
    contentType: "image/png",
  });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});
