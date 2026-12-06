import { frameWorkspace } from "../swift-compat/stage.mjs";
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { PNG } from "pngjs";

// Position of the rising diagonal rule, independent of glass tint and contrast.
function crossing(im, y, near) {
  const row = Array.from(
    { length: 600 },
    (_, x) => im.data[4 * (y * im.width + x + 830)],
  );
  const mid = (Math.min(...row) + Math.max(...row)) / 2;
  return row
    .flatMap((v, x) =>
      v > mid && row[x - 1] <= mid
        ? [829 + x + (mid - row[x - 1]) / (v - row[x - 1])]
        : [],
    )
    .sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
}
function deviation(im) {
  // 2×: y=100 is bare paper; y=90 is a pixel inside the header's lip.
  const straight = crossing(im, 100, 1100) - 10;
  return crossing(im, 90, straight) - straight;
}
test("scrolled diagonal rule under the pane title bevel", async ({
  page,
  browserName,
}, info) => {
  await page.goto("/");
  await page.bringToFront();
  const snap = await frameWorkspace(page);
  const win = page.locator(".browser");
  await page.locator(".tab-select").filter({ hasText: "Reading list" }).click();
  const frame = await (
    await page.locator(".sample-webview").elementHandle()
  ).contentFrame();
  await frame.addStyleTag({ path: "swift-compat/pane-rule.css" });
  await frame.evaluate(() => scrollTo(0, 160));
  await win.focus();
  await page.mouse.move(0, 0);
  const native = fs.readFileSync(
      new URL("./native/window-reading-probe.png", import.meta.url),
    ),
    on = await snap();
  await win.evaluate((el) => el.removeAttribute("data-pane-lens"));
  const off = await snap();
  const [target, bent, plain] = [native, on, off].map((bytes) =>
    deviation(PNG.sync.read(bytes)),
  );
  for (const [name, bytes] of [
    ["native", native],
    ["lens", on],
    ["CSS", off],
  ])
    await info.attach(name, { body: bytes, contentType: "image/png" });
  await info.attach("displacement", {
    body: JSON.stringify({ target, bent, plain }),
    contentType: "application/json",
  });
  expect(Math.abs(target)).toBeGreaterThan(8);
  if (browserName === "chromium")
    expect(Math.abs(bent - target)).toBeLessThan(Math.abs(plain - target) / 2);
  else
    expect(Math.abs(bent - target)).toBeLessThanOrEqual(
      Math.abs(plain - target) + 1,
    );
});
