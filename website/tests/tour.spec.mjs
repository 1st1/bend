import { test, expect } from "@playwright/test";
test("lifted tab keeps its grab point, opens a slot, and previews the join destination", async ({
  page,
}, info) => {
  await page.goto("/");
  await page.locator(".browser").scrollIntoViewIfNeeded();
  const row = (id) => page.locator(`[data-tab-id="${id}"]`);
  await row("reading").locator(".tab-select").click();
  const a = await row("field").boundingBox(),
    c = await row("screen").boundingBox();
  const x = a.x + 55,
    y = a.y + 14;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3, y);
  await expect(page.locator(".lifted-row")).toHaveCount(0);
  const sidebar = await page.locator(".sidebar").boundingBox(),
    edge = sidebar.x + sidebar.width - 2,
    below = c.y + c.height + 25;
  await page.mouse.move(edge, below);
  await expect(row("field").locator(".tab-select")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(row("field")).toHaveCSS("opacity", "0");
  const lifted = await page.locator(".lifted-row").boundingBox();
  expect(Math.abs(lifted.x - (edge - 55))).toBeLessThan(1);
  expect(Math.abs(lifted.y - (below - 14))).toBeLessThan(1);
  expect(lifted.width).toBeCloseTo(a.width, 0);
  await expect
    .poll(async () => Math.round((await row("reading").boundingBox()).y))
    .toBe(Math.round(a.y));
  expect(
    await page
      .locator("[data-tab-slot]")
      .evaluateAll((es) => es.map((e) => e.dataset.tabSlot)),
  ).toEqual(["field", "reading", "screen"]);
  await page
    .locator(".browser")
    .screenshot({ path: info.outputPath("lifted-row.png") });
  await page.mouse.move(x, a.y + a.height / 2);
  await expect(page.locator(".tab-join-badge")).toBeVisible();
  await expect(row("reading").locator(".tab-select")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(
    page.locator(".lifted-row,.tab-join-badge,.detached-tab-card"),
  ).toHaveCount(0);
  await expect(row("field")).toHaveCSS("opacity", "1");
  await expect(row("reading").locator(".tab-select")).toHaveAttribute(
    "aria-current",
    "page",
  );
});
test("dragging a pane over itself supplies a miniature but never offers a split", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const set = DataTransfer.prototype.setDragImage;
    DataTransfer.prototype.setDragImage = function (el, x, y) {
      window.dragThumbnail =
        el.classList.contains("pane-drag-card") && !!el.querySelector(".pane");
      return set.call(this, el, x, y);
    };
  });
  await page.goto("/");
  await page.locator(".browser").scrollIntoViewIfNeeded();
  const name = await page.locator(".pane-name").boundingBox(),
    pane = await page.locator(".pane").boundingBox();
  await page.mouse.move(name.x + 10, name.y + 10);
  await page.mouse.down();
  await page.mouse.move(pane.x + 40, pane.y + 80, { steps: 8 });
  await page.mouse.move(pane.x + 45, pane.y + 90);
  await expect.poll(() => page.evaluate(() => window.dragThumbnail)).toBe(true);
  await expect(page.locator(".drop-zone")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator(".pane")).toHaveCount(1);
});
test("row edges reorder in both directions; joining a split tab keeps its entire tree", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").scrollIntoViewIfNeeded();
  const row = (id) => page.locator(`[data-tab-id="${id}"]`),
    rows = page.locator(".tabrow .tab-select");
  await row("field").dragTo(row("screen"), {
    targetPosition: { x: 70, y: 32 },
  });
  await expect(rows).toHaveText(["Reading list", "Screening room", "New tab"]);
  await row("field").dragTo(row("reading"), {
    targetPosition: { x: 70, y: 2 },
  });
  await expect(rows).toHaveText(["New tab", "Reading list", "Screening room"]);
  await page.locator(".browser").focus();
  await page.keyboard.press("Meta+d");
  await row("field").dragTo(row("reading"), {
    targetPosition: { x: 70, y: 17 },
  });
  await expect(row("field")).toHaveCount(0);
  await expect(page.locator(".pane")).toHaveCount(3);
  await expect(row("reading").locator(".tab-select")).toHaveAttribute(
    "aria-current",
    "page",
  );
});
test("collapsed sidebar shares the first pane header and peeks without resizing panes", async ({
  page,
}) => {
  await page.goto("/");
  const pane = page.locator(".pane").first();
  await page.locator(".browser").focus();
  await page.keyboard.press("Meta+d");
  const top = (await pane.boundingBox()).y;
  await page.keyboard.press("Meta+Shift+s");
  await expect(
    pane.getByRole("button", { name: "Show sidebar" }),
  ).toBeVisible();
  await expect(page.locator(".sidebar-slot")).toHaveCount(0);
  const bounds = await pane.boundingBox();
  expect(bounds.y).toBe(top);
  await page.locator(".sidebar-edge").hover();
  await expect(page.locator(".floating-sidebar")).toBeVisible();
  expect(await pane.boundingBox()).toEqual(bounds);
  await page.getByRole("button", { name: "Keep sidebar open" }).click();
  await expect(
    page.getByRole("button", { name: "Hide sidebar" }),
  ).toBeVisible();
  await expect(page.locator(".pane-window-controls")).toHaveCount(0);
});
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
  await page.locator(".tree-leaf").evaluateAll(els=>
    Promise.all(els.flatMap(el=>el.getAnimations().map(a=>a.finished.catch(()=>{})))));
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
test("Hacker Notes favorite opens a local feed and its stories", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Favorite: Hacker Notes" }).click();
  await expect(
    page.getByRole("heading", { name: "Hacker Notes" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /contour map/ }).click();
  await expect(
    page.getByRole("heading", { name: /North traverse/ }),
  ).toBeVisible();
});
