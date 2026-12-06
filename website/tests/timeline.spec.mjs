import { frameWorkspace } from "../swift-compat/stage.mjs";
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { compareFrame } from "../swift-compat/pixels.mjs";

const steps = JSON.parse(
  fs.readFileSync(new URL("../swift-compat/timeline.json", import.meta.url)),
);
test("held tab glass follows the sidebar and pane backings", async ({
  page,
}, info) => {
  await page.goto("/");
  const snap = await frameWorkspace(page);
  await page.locator(".browser").focus();
  // Same held gesture as the native recorder: the capsule straddles the
  // sidebar edge, so an opaque gray drag ghost cannot match both halves.
  for (const step of steps) {
    await page.mouse.move(step.x, step.y);
    if (step.event === "down") await page.mouse.down();
    if (step.event === "up") await page.mouse.up();
    if (step.frame === "reorder-gap") break;
  }
  await expect(page.locator(".lifted-row")).toBeVisible();
  const actual = await snap();
  await page.mouse.up();
  await info.attach("held-tab", { body: actual, contentType: "image/png" });
  const sample = (bytes) => {
    const im = PNG.sync.read(bytes);
    return [246, 340].map((x) =>
      Array.from({ length: 3 }, (_, c) => {
        let sum = 0;
        // Below the glyphs: character widths differ across text rasterizers.
        for (let y = 646; y < 656; y++)
          for (let i = 2 * x - 4; i < 2 * x + 4; i++)
            sum += im.data[4 * (y * im.width + i) + c];
        return sum / 80;
      }),
    );
  };
  const native = sample(
    fs.readFileSync(
      new URL("./native/window-timeline-reorder-gap.png", import.meta.url),
    ),
  );
  const web = sample(actual);
  for (let c = 0; c < 3; c++) {
    expect(
      web[0][c] - web[1][c],
      "glass transmits the change of backing",
    ).toBeGreaterThan((native[0][c] - native[1][c]) * 0.45);
    for (let i = 0; i < 2; i++)
      expect(
        Math.abs(web[i][c] - native[i][c]),
        "native capsule interior tint",
      ).toBeLessThan(10);
  }
});
test("foreground gesture timeline and crowded sidebar", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  await page.goto("/");
  await page.bringToFront();
  const snap = await frameWorkspace(page);
  const win = page.locator(".browser"),
    tabs = page.locator(".tablist");
  await win.focus();
  const origin = await win.boundingBox();
  const failures = [];
  if (process.env.BEND_REPLAY_ONLY !== "1") {
    const meta = JSON.parse(
      fs.readFileSync(new URL("./native/platform.json", import.meta.url)),
    );
    const digest = createHash("sha256")
      .update(
        fs.readFileSync(
          new URL("../swift-compat/timeline.json", import.meta.url),
        ),
      )
      .digest("hex");
    if (meta.timelineSHA256 !== digest)
      failures.push(
        "Timeline references missing or stale; record the current gesture script on the Golden Gate guest.",
      );
  }
  for (const step of steps) {
    if (step.x != null)
      await page.mouse.move(origin.x + step.x, origin.y + step.y);
    if (step.event === "down") await page.mouse.down();
    if (step.event === "up") await page.mouse.up();
    if (step.event === "openTabs") {
      const count = await tabs.locator("[data-tab-slot]").count();
      for (let i = 0; i < step.count; i++) {
        await win.focus();
        await tabs.locator(".tab-select").last().click({button:"right"});
        await page.getByRole("menuitem",{name:"New tab",exact:true}).click();
      }
      await expect(tabs.locator("[data-tab-slot]")).toHaveCount(
        count + step.count,
      );
    }
    if (step.event === "scrollTabs")
      await tabs.evaluate((el, y) => (el.scrollTop = y), step.offset);
    if (step.settle) await page.waitForTimeout(step.settle);
    if (!step.frame) continue;
    await expect(win).toHaveAttribute("data-key", "true");
    if (step.frame === "lifted" || step.frame === "reorder-gap")
      await expect(page.locator(".lifted-row")).toBeVisible();
    if (step.frame === "join-hover")
      await expect(
        page.locator('[data-tab-id="reading"] .tab-select'),
      ).toHaveAttribute("aria-current", "page");
    if (step.frame === "pane-edge")
      await expect(page.locator(".drop-zone.right")).toBeVisible();
    if (step.frame === "after-drop")
      await expect(page.locator(".tree-leaf")).toHaveCount(2);
    if (step.event === "scrollTabs") {
      await expect(page.locator(".overflow-above")).toHaveCount(
        step.offset > 0 ? 1 : 0,
      );
      await expect(page.locator(".overflow-below")).toHaveCount(
        step.offset < 100000 ? 1 : 0,
      );
      // Read from the pills in the native 26B131 frames: a clipped row is
      // still visible, so do not include it in either hidden-row count.
      await expect(page.locator(".overflow-pill")).toHaveText(
        step.frame === "overflow-partial"
          ? ["4 more tabs", "10 more tabs"]
          : ["15 more tabs"],
      );
    }
    const actual = await snap();
    if (process.env.BEND_REPLAY_ONLY === "1") {
      await info.attach(step.frame, { body: actual, contentType: "image/png" });
      continue;
    }
    const ref = new URL(
      `./native/window-timeline-${step.frame}.png`,
      import.meta.url,
    );
    const error = await compareFrame(
      info,
      step.frame,
      actual,
      fs.existsSync(ref) ? fs.readFileSync(ref) : null,
    );
    if (error) failures.push(error);
  }
  expect(failures).toEqual([]);
});
