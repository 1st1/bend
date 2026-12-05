import { test, expect } from "@playwright/test";
test("address lookup, command split, drag and keyboard switching", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await page.keyboard.press("Meta+l");
  await page.getByLabel("Address or search").fill("What's New");
  await page.keyboard.press("Enter");
  await expect(page.locator(".nativepage h2")).toHaveText("What’s New");
  await page.keyboard.press("Meta+Shift+p");
  await page.getByLabel("Filter commands").fill("Split Right");
  await page.keyboard.press("Enter");
  await expect(page.locator(".pane")).toHaveCount(2);
  await page
    .locator(".pane-name")
    .last()
    .dragTo(page.locator(".sidebar"), { targetPosition: { x: 15, y: 350 } });
  await expect(page.locator(".tabrow")).toHaveCount(2);
  await expect(page.locator(".pane")).toHaveCount(1);
  await page.locator(".browser").focus();
  await page.keyboard.down("Control");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog", { name: "Recent tabs" })).toBeVisible();
  await page.keyboard.up("Control");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".nativepage h2")).toHaveText("What’s New");
});
test("chat persists per tab; local film plays in the sidebar", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /03 Tab chat/ }).click();
  await page.getByLabel("Chat message").fill("Summarize this page");
  await page.getByLabel("Send message").click();
  await expect(page.locator(".bubble.assistant")).toHaveCount(2);
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(page.locator(".chat")).toHaveCount(0);
  await page.locator(".tab-select").first().click();
  await expect(page.locator(".bubble.assistant")).toHaveCount(2);
  await page.getByRole("button", { name: /04 Mini-player/ }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(() => page.locator(".sidebar video").evaluate((v) => v.currentTime))
    .toBeGreaterThan(0.1);
  await expect
    .poll(() => page.locator(".sidebar video").evaluate((v) => v.duration))
    .toBeGreaterThan(7);
  await page.getByLabel("Video options").click();
  await page.getByRole("button", { name: "Return Video to Tab" }).click();
  await expect(page.locator(".theater video")).toHaveCount(1);
});
test("small viewport has usable sidebar and pointer-accessible menus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByLabel("Show sidebar").click();
  await page.getByRole("button", { name: "Favorite: Ridge survey" }).click();
  await expect(page.locator(".pane-name")).toContainText("Ridge survey");
  await expect(page.locator(".sidebar")).toHaveCount(0);
  await page
    .locator(".demo-access")
    .getByRole("button", { name: /Commands/ })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
