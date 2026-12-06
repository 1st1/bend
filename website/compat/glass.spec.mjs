import { test, expect } from "@playwright/test";

test("workspace uses CSS blur without a WebGL context and can switch to opaque", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    window.webGLRequests = 0;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type.includes("webgl")) window.webGLRequests++;
      return original.call(this, type, ...args);
    };
  });
  await page.goto("/");
  const win = page.locator(".browser");
  await expect(win).toHaveCSS("backdrop-filter", /blur/);
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(
    page.frameLocator(".sample-webview").getByRole("heading"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Experiments" }).click();
  await page.getByRole("button", { name: "Opaque chrome" }).click();
  await expect(win).toHaveCSS("backdrop-filter", "none");
  expect(await page.evaluate(() => window.webGLRequests)).toBe(0);
});
