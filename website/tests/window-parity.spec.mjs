import { splitRight } from "./workspace-controls.mjs";
import { frameWorkspace } from "../swift-compat/stage.mjs";
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { checkContours } from "./chrome-contours.mjs";
import { compareFrame, regionRGB } from "../swift-compat/pixels.mjs";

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
  "player",
];
for (const scene of scenes)
  test(`native window / ${scene}`, async ({ page }, info) => {
    await page.goto("/");
    await page.addStyleTag({
      content: `.stage{background:rgb(82,92,99)}.stage-grain{display:none}.browser{width:1000px;height:620px}`,
    });
    const win = page.locator(".browser");
    await page.bringToFront();
    await win.scrollIntoViewIfNeeded();
    await win.focus();
    const select = (title) =>
      page.locator(".tab-select").filter({ hasText: title }).click();
    if (scene === "split") {
      await win.focus();
      await splitRight(page);
    }
    if (scene === "chat") await page.getByRole("tab", {name:"AI",exact:true}).click();
    if (scene === "address") {
      await win.focus();
      await page.getByRole("button",{name:"Address",exact:true}).click();
      await page.getByLabel("Address or search").fill("What's new");
    }
    if (scene === "commands") {
      await page
        .locator(".demo-access")
        .getByRole("button", { name: /Commands/ })
        .click();
      await page.getByLabel("Filter commands").fill("Split");
    }
    const photo = ["wallpaper", "opaque"].includes(scene);
    if (scene === "reading" || scene === "recent" || scene === "wallpaper") {
      await select("Reading list");
      await expect(
        page.frameLocator(".sample-webview").getByRole("heading"),
      ).toBeVisible();
      if (scene === "recent") {
        await select("New tab");
        await page.getByRole("button",{name:"Recent tabs",exact:true}).click();
        await page.keyboard.press("ArrowDown");
        await expect(
          page.getByRole("dialog", { name: "Recent tabs" }),
        ).toBeVisible();
      }
    }
    if (scene === "opaque") {
      await page.getByRole("button", { name: "Experiments" }).click();
      await page.getByRole("button", { name: "Opaque chrome" }).click();
    }
    if (scene === "player") {
      await select("Screening room");
      await page.getByLabel("Play film").click();
      await page.getByLabel("Pause film").click();
      await select("New tab");
    }
    const capture = await frameWorkspace(page, photo);
    await page.mouse.move(0, 0);
    const expected = fs.readFileSync(
      new URL(`./native/window-${scene}.png`, import.meta.url),
    );
    await expect(win).toHaveAttribute("data-key", "true");
    const actual = await capture({ animations: "disabled" });
    const error = await compareFrame(
      info,
      scene,
      actual,
      expected,
      async (web, native) => {
        const regions = await win.evaluate((el) => {
          const origin = el.getBoundingClientRect();
          const parts = {
            sidebar: ".sidebar",
            toolbar: ".pane-head",
            body: ".page-body",
            selectedTab: ".tabrow.selected",
            composer: ".composer",
            chatHeader: ".chat header",
            popup: ".palette",
            player: ".player",
          };
          return Object.entries(parts).flatMap(([key, selector]) => {
            const rect = el.querySelector(selector)?.getBoundingClientRect();
            return rect
              ? [
                  [
                    key,
                    [
                      rect.left - origin.left,
                      rect.top - origin.top,
                      rect.width,
                      rect.height,
                    ],
                  ],
                ]
              : [];
          });
        });
        await info.attach("region-scores.json", {
          body: JSON.stringify(
            Object.fromEntries(
              regions.map(([key, box]) => [key, regionRGB(web, native, box)]),
            ),
            null,
            2,
          ),
          contentType: "application/json",
        });
        if (photo) checkContours(native, web, scene);
      },
    );
    expect(error, "strict RGBA parity").toBeNull();
  });
