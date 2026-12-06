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
  await page.addStyleTag({
    content:
      ".stage{position:fixed;inset:0 auto auto 0;width:1000px;height:620px;padding:0;z-index:100;background:rgb(82,92,99)}.stage-grain{display:none}.browser{width:1000px;height:620px}",
  });
  const win = page.locator(".browser");
  await page.locator(".tab-select").filter({ hasText: "Reading list" }).click();
  const frame = await (
    await page.locator(".sample-webview").elementHandle()
  ).contentFrame();
  await frame.addStyleTag({ path: "swift-compat/pane-rule.css" });
  await frame.evaluate(() => scrollTo(0, 160));
  await win.focus();
  await page.mouse.move(0, 0);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  const snap = () =>
    page.screenshot({ clip: { x: 0, y: 0, width: 1000, height: 620 } });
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
