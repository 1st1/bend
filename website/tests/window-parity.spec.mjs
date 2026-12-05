import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";
import fs from "node:fs";
import { checkContours } from "./chrome-contours.mjs";

// Size and backing only. Every scene below operates the public interactive tour;
// there are no fixture-only versions of controls, pages, or workspace CSS.
const scenes = [
  "start",
  "split",
  "chat",
  "address",
  "commands",
  "recent",
  "reading",
  "wallpaper",
  "opaque",
  "packaged",
  "player",
];
test("scrolling page colors pass beneath the stationary glass toolbar", async ({
  page,
}) => {
  await page.goto("/");
  await page.addStyleTag({ content: ".browser{height:400px;width:1000px}" });
  await page.locator(".tab-select").filter({ hasText: "Reading list" }).click();
  const sheet = page.frameLocator(".sample-webview").locator("html");
  await expect(sheet.getByRole("heading")).toBeVisible();
  const header = page.locator(".pane-head");
  await header.scrollIntoViewIfNeeded();
  const bounds = await header.boundingBox();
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
  expect(await header.boundingBox()).toEqual(bounds);
});
for (const scene of scenes)
  test(`native window / ${scene}`, async ({ page }, info) => {
    await page.goto("/");
    await page.addStyleTag({
      content: `.stage{background:rgb(82,92,99)}.stage-grain{display:none}.browser{width:1000px;height:620px}`,
    });
    const win = page.locator(".browser");
    await win.scrollIntoViewIfNeeded();
    const select = (title) =>
      page.locator(".tab-select").filter({ hasText: title }).click();
    if (scene === "split") {
      await win.focus();
      await page.keyboard.press("Meta+d");
    }
    if (scene === "chat")
      await page
        .locator(".demo-access")
        .getByRole("button", { name: "Chat", exact: true })
        .click();
    if (scene === "address") {
      await win.focus();
      await page.keyboard.press("Meta+l");
      await page.getByLabel("Address or search").fill("What's new");
    }
    if (scene === "commands") {
      await page
        .locator(".demo-access")
        .getByRole("button", { name: /Commands/ })
        .click();
      await page.getByLabel("Filter commands").fill("Split");
    }
    const photo = ["wallpaper", "opaque", "packaged"].includes(scene);
    if (
      scene === "reading" ||
      scene === "recent" ||
      ["wallpaper", "packaged"].includes(scene)
    ) {
      await select("Reading list");
      await expect(
        page.frameLocator(".sample-webview").getByRole("heading"),
      ).toBeVisible();
      if (scene === "recent") {
        await select("New tab");
        await page.keyboard.down("Control");
        await page.keyboard.press("Tab");
        await expect(
          page.getByRole("dialog", { name: "Recent tabs" }),
        ).toBeVisible();
      }
    }
    if (scene === "opaque")
      await page.getByRole("button", { name: "Opaque chrome" }).click();
    if (scene === "player") {
      await select("Screening room");
      await page.getByLabel("Play film").click();
      await page.getByLabel("Pause film").click();
      await select("New tab");
    }
    await page.addStyleTag({
      content: `.stage{position:fixed;inset:0 auto auto 0;padding:0;z-index:100;width:1000px;height:620px;border-radius:0}`,
    });
    await page.mouse.move(0, 0);
    if (photo) {
      // Render the production wallpaper and its lens, at the native desktop
      // size, rather than substituting a flat backdrop on the stage itself.
      await page.addStyleTag({
        content: `.stage{width:1120px;height:740px;padding:60px}.stage-grain{display:block}`,
      });
      if (scene !== "opaque")
        await expect
          .poll(() =>
            page
              .locator(".lens-edge")
              .first()
              .evaluate((el) => el.width),
          )
          .toBe(1000);
    }
    let expected;
    if (scene === "packaged") {
      // Unmodified 2048×1536 Retina desktop from the running Bend Debug.app.
      // WindowServer reported (8,90,1000,620) in top-left point coordinates.
      const screen = PNG.sync.read(
        fs.readFileSync(
          new URL("./captures/packaged-desktop.png", import.meta.url),
        ),
      );
      const window = new PNG({ width: 2000, height: 1240 });
      PNG.bitblt(screen, window, 16, 180, 2000, 1240, 0, 0);
      expected = PNG.sync.write(window);
      await page.locator(".tab-select").filter({ hasText: "New tab" }).hover();
      await expect(page.locator(".tabrow:hover .tab-close")).toBeVisible();
    } else
      expected = fs.readFileSync(
        new URL(`./native/window-${scene}.png`, import.meta.url),
      );
    const actual = await win.screenshot({ animations: "disabled" });
    const n = PNG.sync.read(expected),
      w = PNG.sync.read(actual);
    expect([w.width, w.height]).toEqual([n.width, n.height]);
    if (photo) checkContours(n, w, scene);
    const diff = new PNG({ width: n.width, height: n.height });
    let total = 0;
    for (let i = 0; i < n.data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const delta = Math.abs(w.data[i + c] - n.data[i + c]);
        diff.data[i + c] = Math.min(255, delta * 4);
        total += delta;
      }
      diff.data[i + 3] = 255;
    }
    for (const [name, data] of [
      ["swift", expected],
      ["react", actual],
      ["difference-4x", PNG.sync.write(diff)],
    ]) {
      fs.writeFileSync(info.outputPath(name + ".png"), data);
      await info.attach(name, { body: data, contentType: "image/png" });
    }
    // Dark empty pixels should not buy forgiveness for missing or misplaced controls.
    // Compare contrast edges in both directions within two CSS pixels, separately
    // for each occupied region. Also test RGB (edges alone miss the wrong material).
    const box = (x, y, width, height) => [
      x * 2,
      y * 2,
      (x + width) * 2,
      (y + height) * 2,
    ];
    const regions = {
      sidebar: box(8, 8, 240, 235),
      toolbar: box(256, 6, 738, 40),
      body: box(256, 48, 738, 565),
    };
    if (photo) {
      if (scene === "packaged") regions.hoveredTab = box(10, 120, 236, 34);
      regions.tabs = box(10, 119, 236, 117);
      regions.selectedTab = box(10, scene === "opaque" ? 120 : 161, 236, 34);
    }
    if (scene === "chat") {
      regions.composer = box(640, 490, 354, 124);
      regions.chatHeader = box(645, 6, 349, 40);
    }
    if (scene === "player") regions.player = box(5, 453, 245, 161);
    if (["commands", "address", "recent"].includes(scene))
      regions.popup = box(385, 127, 480, scene !== "recent" ? 165 : 142);
    const edges = (im) => {
      const bits = new Uint8Array(im.width * im.height);
      for (let y = 1; y < im.height - 1; y++)
        for (let x = 1; x < im.width - 1; x++) {
          const k = y * im.width + x;
          const l = (j) => im.data[j * 4 + 1];
          if (
            Math.max(
              Math.abs(l(k) - l(k + 1)),
              Math.abs(l(k) - l(k + im.width)),
            ) > 25
          )
            bits[k] = 1;
        }
      return bits;
    };
    const a = edges(n),
      b = edges(w);
    function near(mask, k) {
      for (let j = -4; j <= 4; j++)
        for (let i = -4; i <= 4; i++)
          if (mask[k + j * n.width + i]) return true;
      return false;
    }
    const scores = {};
    for (const [label, [x0, y0, x1, y1]] of Object.entries(regions)) {
      let totalA = 0,
        totalB = 0,
        lost = 0,
        added = 0,
        rgb = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          let k = y * n.width + x;
          if (a[k]) {
            totalA++;
            if (!near(b, k)) lost++;
          }
          if (b[k]) {
            totalB++;
            if (!near(a, k)) added++;
          }
          for (let c = 0; c < 3; c++)
            rgb += Math.abs(w.data[4 * k + c] - n.data[4 * k + c]);
        }
      expect(totalA, label + " native contrast").toBeGreaterThan(50);
      scores[label] = [
        rgb / ((x1 - x0) * (y1 - y0) * 3),
        lost / Math.max(1, totalA),
        added / Math.max(1, totalB),
      ].map((v) => Number(v.toFixed(3)));
    }
    await info.attach("region-scores.json", {
      body: JSON.stringify(scores, null, 2),
      contentType: "application/json",
    });
    expect(total / (n.width * n.height * 3)).toBeLessThan(4);
    for (const [label, [color, missing, extra]] of Object.entries(scores)) {
      expect.soft(color, label + " color").toBeLessThan(9);
      const edgeBudget =
        ["sidebar", "toolbar", "player"].includes(label) ||
        ["start", "split", "reading"].includes(scene)
          ? 0.1
          : 0.2;
      expect
        .soft(missing, label + " missing structure")
        .toBeLessThan(edgeBudget);
      expect.soft(extra, label + " extra structure").toBeLessThan(edgeBudget);
    }
  });
