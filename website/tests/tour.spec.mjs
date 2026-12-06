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
  await page.goto("/");
  await page.locator(".browser").scrollIntoViewIfNeeded();
  const name = await page.locator(".pane-name").boundingBox(),
    pane = await page.locator(".pane").boundingBox();
  await page.mouse.move(name.x + 10, name.y + 10);
  await page.mouse.down();
  await page.mouse.move(pane.x + 40, pane.y + 80, { steps: 8 });
  await page.mouse.move(pane.x + 45, pane.y + 90);
  await expect(page.locator(".pane-drag-card .pane")).toBeVisible();
  await expect(page.locator(".drop-zone")).toHaveCount(0);
  const win = await page.locator(".browser").boundingBox();
  await page.mouse.move(win.x + win.width / 2, win.y - 30);
  const card = page.locator(".pane-drag-card");
  await expect(card).toBeVisible();
  expect(
    await card.evaluate((el) => {
      el.inert = false;
      el.style.pointerEvents = "auto";
      const r = el.getBoundingClientRect();
      return el.contains(
        document.elementFromPoint(r.left + r.width / 2, r.top + 6),
      );
    }),
  ).toBe(true);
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
  await page
    .locator(".tree-leaf")
    .evaluateAll((els) =>
      Promise.all(
        els.flatMap((el) =>
          el.getAnimations().map((a) => a.finished.catch(() => {})),
        ),
      ),
    );
  await page
    .locator(".pane-name")
    .last()
    .dragTo(page.locator(".sidebar"), { targetPosition: { x: 15, y: 350 } });
  // Visiting a favorite's URL is not an explicit favorite association.
  await expect(page.locator(".tabrow")).toHaveCount(4);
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
  const favorite = page.getByRole("button", { name: "Favorite: Hacker Notes" });
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "New tab", exact: true }).click();
  await favorite.hover();
  await expect(page.locator(".tab-preview .paper.atlas")).toBeVisible();
  await favorite.click();
  await expect(
    page.getByRole("heading", { name: /North traverse/ }),
  ).toBeVisible();
});

test("favorite tiles move across rows without opening the dragged page", async ({
  page,
}) => {
  await page.goto("/");
  const grid = page.locator(".favorite-grid");
  const buttons = grid.locator(".favorite-slot button");
  const labels = () => buttons.evaluateAll((es) => es.map((e) => e.ariaLabel));
  const before = await labels(),
    a = await buttons.first().boundingBox(),
    b = await buttons.last().boundingBox();
  await buttons.first().scrollIntoViewIfNeeded();
  const drag = async () => {
    await page.mouse.move(a.x + 12, a.y + 10);
    await page.mouse.down();
    await page.mouse.move(b.x + 12, b.y + 10, { steps: 8 });
  };
  await drag();
  await expect(grid.locator(".favorite-lift")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await labels()).toEqual(before);
  await drag();
  await page.mouse.up();
  expect(await labels()).toEqual([...before.slice(1), before[0]]);
  await expect(grid.locator("[aria-pressed=true]")).toHaveCount(0);
});

test("pane drag opens a sidebar slot without clipping the displaced last row", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await page.keyboard.press("Meta+d");
  const title = page.locator(".canvas .pane-name").last();
  await title.hover();
  const slots = page.locator("[data-tab-slot]"),
    first = await slots.first().boundingBox();
  await page.mouse.down();
  await page.mouse.move(first.x + 30, first.y + 1, { steps: 8 });
  await expect(page.locator(".lifted-row")).toBeVisible();
  await expect(slots.last().locator(".tabrow")).toHaveCSS("--slots", "1");
  await expect
    .poll(
      () =>
        slots.last().evaluate(async (slot) => {
          const el = slot.firstElementChild;
          await Promise.all(
            el.getAnimations().map((a) => a.finished.catch(() => {})),
          );
          const r = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(r.left + 45, r.bottom - 2),
          );
        }),
      { message: "bottom of the shifted row remains painted and hittable" },
    )
    .toBe(true);
  await page.mouse.up();
  await expect(slots).toHaveCount(4);
  await expect(slots.first()).not.toHaveAttribute("data-tab-slot", "field");
});

test("the lifted tab stays painted past the window edge while the pointer is inside", async ({
  page,
}) => {
  await page.goto("/");
  const row = page.locator("[data-tab-id=field]");
  await row.scrollIntoViewIfNeeded();
  const a = await row.boundingBox(),
    w = await page.locator(".browser").boundingBox();
  await page.mouse.move(a.x + 20, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(w.x + w.width - 8, w.y + 80, { steps: 4 });
  const lift = page.locator(".lifted-row");
  await expect(lift).toBeVisible();
  const painted = await lift.evaluate((el) => {
    el.inert = false;
    el.style.pointerEvents = "auto";
    const r = el.getBoundingClientRect(),
      edge = el.parentElement.getBoundingClientRect().right;
    return el.contains(
      document.elementFromPoint(edge + 2, r.top + r.height / 2),
    );
  });
  expect(painted).toBe(true);
  await page.keyboard.press("Escape");
  await page.mouse.up();
});

test("sidebar and chat resize edges retain their blue indicator during drag", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await page.keyboard.press("Meta+Shift+c");
  for (const side of ["sidebar", "chat"]) {
    const strip = page.getByRole("separator", { name: `Resize ${side}` });
    await strip.hover();
    const box = await strip.boundingBox();
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + 35);
    await expect(strip).toHaveAttribute("data-resizing", "true");
    expect(
      await strip.evaluate(
        (el) => getComputedStyle(el, "::before").backgroundColor,
      ),
    ).toBe("rgb(10, 132, 255)");
    await page.mouse.up();
    await expect(strip).not.toHaveAttribute("data-resizing", "true");
  }
});

test("tab and domain menus act on their own targets", async ({ page }) => {
  await page.goto("/");
  const row = page.getByRole("button", { name: "Reading list", exact: true });
  await row.click({ button: "right" });
  // 2× AppKit capture on 27.2.1: 444 × 426 device pixels for these eight commands.
  const menu = await page
    .getByRole("menu", { name: "Tab actions" })
    .boundingBox();
  expect(menu.width).toBeCloseTo(222, 0);
  expect(menu.height).toBeCloseTo(213, 0);
  await page.getByRole("menuitem", { name: "Pin tab" }).click();
  await expect(page.locator("[data-tab-id=field] .tab-select")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await row.click({ button: "right" });
  await expect(
    page.getByRole("menuitem", { name: "Close tab", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await row.click();
  const site = page.getByRole("button", { name: "Website permissions" });
  await site.click();
  await page.getByRole("menuitem", { name: "Camera" }).hover();
  await page.getByRole("menuitemradio", { name: "Block" }).click();
  await site.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Camera" }).hover();
  await expect(
    page.getByRole("menuitemradio", { name: "Block" }),
  ).toBeChecked();
});

test("chat replaces clipped panes with a reachable native recovery action", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: /03 Tab chat/ }).click();
  await expect(page.locator(".pane-overflow")).toContainText(
    "1 pane doesn’t fit.",
  );
  await page.getByRole("button", { name: "Open in separate tabs" }).click();
  await expect(page.locator(".canvas .tree-leaf")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: /North traverse/ }),
  ).toBeVisible();
});

test("address and command rows emphasize matched text, not chrome selection", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await page.keyboard.press("Meta+l");
  const address = page.getByLabel("Address or search");
  await address.fill("ri");
  const option = page.getByRole("option").filter({ hasText: "Ridge survey" });
  await expect(option.locator("strong mark")).toHaveText("Ri");
  await expect(option.locator("small mark")).toHaveText("ri");
  await expect(option).toHaveCSS("user-select", "none");
  await expect(address).toHaveCSS("user-select", "text");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Meta+Shift+p");
  await page.getByLabel("Filter commands").fill("split");
  await expect(
    page.getByRole("option").first().locator("strong mark"),
  ).toHaveText(/split/i);
});
