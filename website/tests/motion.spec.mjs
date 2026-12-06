import { test, expect } from "@playwright/test";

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
    await page.keyboard.press("Meta+d");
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
    await page.keyboard.press("Meta+Shift+s");
    if (!reduced) {
      const panel = win.locator(".sidebar-slot");
      await expect(panel).toHaveAttribute("inert", "");
      const x = await panel.evaluate((el) =>
        parseFloat(getComputedStyle(el).marginLeft),
      );
      expect(x).toBeLessThan(0);
      expect(x).toBeGreaterThan(-250);
      await panel.evaluate((el) =>
        el.getAnimations().forEach((a) => a.finish()),
      );
    }
    await expect(win.locator(".sidebar-slot")).toHaveCount(0);
    await page.keyboard.press("Meta+Shift+c");
    await expect(win.locator(".chat")).toBeVisible();
    await page.keyboard.press("Control+Tab");
    await page.keyboard.up("Control");
    await expect(win.locator(".chat")).toHaveCount(0);
  });
