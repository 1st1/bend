import { splitRight } from "./workspace-controls.mjs";
import { test, expect } from "@playwright/test";

test("only empty window chrome moves the demo window freely across the desktop", async ({
  page,
}) => {
  await page.goto("/");
  const seat = page.locator(".window-seat");
  await seat.scrollIntoViewIfNeeded();
  const position = () => seat.evaluate(el=>{
    const r=el.getBoundingClientRect(), stage=el.parentElement.getBoundingClientRect();
    return [r.x-stage.x,r.y-stage.y];
  });
  const origin = await position();
  const dock = page.getByRole("group", { name: "Playground controls" });
  const dockBounds = await dock.boundingBox();
  expect(await page.locator(".stage-grain").boundingBox()).toEqual({
    x: 0, y: 0, ...page.viewportSize(),
  });
  const offset = async () => {
    return (await position()).map((v,i)=>Math.round(v-origin[i]));
  };
  const drag = async (selector, dx, dy, position) => {
    await page.locator(selector).first().hover({ position });
    const r = await page.locator(selector).first().boundingBox();
    const x = r.x + (position?.x ?? r.width / 2),
      y = r.y + (position?.y ?? r.height / 2);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };
  await drag(".side-head", 60, 45, { x: 120, y: 20 });
  expect(await offset()).toEqual([60, 45]);
  await drag(".pane-head", -16, -9, { x: 4, y: 20 });
  expect(await offset()).toEqual([44, 36]);
  expect(await dock.boundingBox()).toEqual(dockBounds);
  for (const selector of [
    ".lights i",
    ".pane-name",
    ".tab-select",
    ".resize-strip",
    ".page-body",
  ]) {
    await drag(selector, 24, 12);
    expect(await offset(), selector).toEqual([44, 36]);
  }
  await page.getByRole("button", {name:"Reset workspace"}).click();
  expect(await offset()).toEqual([0,0]);
});

test("split-tab count gives the close or pin control room only when visible", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await splitRight(page);
  const row = page.locator('[data-tab-id="field"]'),
    count = row.locator("small");
  await page.locator('[data-tab-id="reading"] .tab-select').click();
  const inset = () =>
    count.evaluate((el) =>
      Math.round(
        el.closest(".tabrow").getBoundingClientRect().right -
          el.getBoundingClientRect().right,
      ),
    );
  await expect.poll(inset).toBe(11);
  await row.hover();
  await expect.poll(inset).toBe(35);
  await page.mouse.move(0, 0);
  await expect.poll(inset).toBe(11);
  await row.locator(".tab-select").click({ modifiers: ["Alt"] });
  await page.locator(".browser").focus();
  await page.mouse.move(0, 0);
  await expect(row.getByRole("button", { name: "Unpin tab" })).toBeVisible();
  await expect.poll(inset).toBe(35);
});

for (const reduced of [false, true])
  test(`workspace motion: ${reduced ? "reduced" : "animated"}`, async ({
    page,
  }) => {
    await page.emulateMedia({
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    await page.goto("/");
    const win = page.locator(".browser");
    await win.focus();
    // Hold real Web Animations at their midpoint so hit testing and geometry
    // are inspected in flight, independently of the runner's frame rate.
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, opts) {
        const a = animate.call(this, frames, opts);
        if (this.matches(".panel-slot,.tree-leaf")) {
          a.pause();
          a.currentTime = opts.duration / 2;
        }
        return a;
      };
    });
    await splitRight(page);
    const panes = win.locator(".tree-leaf");
    await expect(panes).toHaveCount(2);
    const opacity = Number(
      await panes.last().evaluate((e) => getComputedStyle(e).opacity),
    );
    if (reduced) expect(opacity).toBe(1);
    else {
      expect(opacity).toBeGreaterThan(0);
      expect(opacity).toBeLessThan(1);
    }
    await panes.evaluateAll((es) =>
      es.forEach((el) => el.getAnimations().forEach((a) => a.finish())),
    );
    await page.getByRole("button",{name:"Hide sidebar",exact:true}).click();
    if (!reduced) {
      const panel = win.locator(".sidebar-slot");
      await expect(panel).toHaveAttribute("inert", "");
      const x = await panel.evaluate((el) =>
        parseFloat(getComputedStyle(el).marginLeft),
      );
      expect(x).toBeLessThan(0);
      expect(x).toBeGreaterThan(-250);
      const atExit = await panel.evaluate(
        (el) =>
          new Promise((resolve) => {
            const a = el.getAnimations()[0];
            a.addEventListener(
              "finish",
              () =>
                resolve(
                  document.querySelector(".canvas").getBoundingClientRect()
                    .width,
                ),
              { once: true },
            );
            a.finish();
          }),
      );
      await expect(panel).toHaveCount(0);
      expect((await win.locator(".canvas").boundingBox()).width).toBeCloseTo(
        atExit,
        0,
      );
    }
    await expect(win.locator(".sidebar-slot")).toHaveCount(0);
    await page.getByRole("tab",{name:"AI",exact:true}).click();
    await expect(win.locator(".chat")).toBeVisible();
    await page.getByRole("tab", {name:"General ergonomics"}).click();
    await page.getByRole("button",{name:"Recent tabs",exact:true}).click();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(win.locator(".chat")).toHaveCount(0);
  });
