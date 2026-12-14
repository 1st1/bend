import { splitRight } from "./workspace-controls.mjs";
import { test, expect } from "@playwright/test";
import fs from "node:fs";
for(const reducedMotion of ["reduce","no-preference"]) {
  test(`reflected Start Page expands and collapses from the keyboard (${reducedMotion})`,async({page})=>{
    await page.emulateMedia({reducedMotion});
    await page.goto("/");
    const screen=page.getByRole("region",{name:"Bend keyboard shortcuts"});
    const groups=JSON.parse(fs.readFileSync(new URL("../src/bend/generated/shortcuts.json",import.meta.url)));
    const row=([label,keys])=>screen.getByRole("group",{name:`${label} ${keys}`,exact:true});
    for(const entry of groups.slice(0,2).flat()) await expect(row(entry)).toBeVisible();
    await expect(row(groups.at(-1)[0])).toHaveCount(0);
    const more=screen.getByRole("button",{name:"See more",exact:true});
    await more.focus();
    await more.press("Enter");
    const less=screen.getByRole("button",{name:"See less",exact:true});
    await expect(less).toBeFocused();
    await expect(less).toHaveAttribute("aria-expanded","true");
    for(const entry of groups.flat()) await expect(row(entry)).toBeVisible();
    const animated=await less.evaluate(el=>{
      el.click();
      return el.closest("section").getAnimations({subtree:true}).some(a=>a.playState==="running");
    });
    expect(animated).toBe(reducedMotion==="no-preference");
    await expect(more).toHaveAttribute("aria-expanded","false");
    await expect(row(groups.at(-1)[0])).toHaveCount(0);
    await expect(screen.locator("[data-swift-exit]")).toHaveCount(0);
  });
}
test("three automatic panes share usable width; cancel restores the divider preview", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  // Make spare space explicit so minimum-width clamping can't mask a 1:2 split.
  await page.setViewportSize({width:2000,height:1000});
  await page.locator(".window-seat").evaluate(el => el.style.maxWidth = "none");
  await splitRight(page);
  await page.keyboard.press("Escape");
  await splitRight(page);
  await page.keyboard.press("Escape");
  const panes = page.locator(".canvas .tree-leaf");
  await expect(panes).toHaveCount(3);
  const widths = () => panes.evaluateAll(els => els.map(el => el.getBoundingClientRect().width));
  const before = await widths();
  expect(Math.min(...before)).toBeGreaterThan(350);
  expect(Math.max(...before)-Math.min(...before)).toBeLessThan(0.05);
  const divider = page.locator(".canvas .divider").last();
  const r = await divider.boundingBox(), x = r.x+r.width/2, y = r.y+r.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+40,y,{steps:4});
  await expect.poll(widths).not.toEqual(before);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect.poll(widths).toEqual(before);
  await divider.press("ArrowRight");
  await expect.poll(widths).not.toEqual(before);
  const after = await widths();
  expect(after.filter((w,i) => Math.abs(w-before[i]) < .05)).toHaveLength(1);
});
test("showcases leave even an offscreen window in place throughout playback", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  const seat = page.locator(".window-seat");
  const header = await page.locator(".side-head").boundingBox();
  await page.mouse.move(header.x + 110, header.y + 18);
  await page.mouse.down();
  await page.mouse.move(header.x + 146, header.y + 37);
  await page.mouse.up();
  const moved = await seat.boundingBox();
  await page.getByRole("tab",{name:"Tiling browser"}).click();
  const play = () => page.getByRole("button",{name:"Split vertically",exact:true}).click();
  await play();
  await expect(page.locator(".demo-pointer")).toBeVisible();
  expect(await seat.boundingBox()).toEqual(moved);
  await expect(page.locator(".canvas .split.horizontal .tree-leaf")).toHaveCount(2);
  await expect(page.locator(".demo-pointer")).not.toBeVisible();
  await seat.evaluate(el => { el.style.translate = "-2000px 1600px"; });
  const parked = await seat.boundingBox();
  await play();
  await expect(page.locator('.drop-zone.right')).toBeVisible();
  expect(await seat.boundingBox()).toEqual(parked);
  await expect(page.locator(".canvas .split.horizontal .tree-leaf")).toHaveCount(2);
  await expect.poll(() => seat.boundingBox()).toEqual(parked);
  await page.getByRole("button",{name:"Show Split below shortcut"}).click();
  await expect(page.getByLabel("Address or search")).toBeFocused();
  await expect(page.getByLabel("Address or search")).not.toBeInViewport();
  expect(await seat.boundingBox()).toEqual(parked);
  await page.keyboard.press("Escape");
  await expect.poll(() => seat.boundingBox()).toEqual(parked);
});
test("keyboard showcases split, type the address and open it in the new pane", async ({page}) => {
  await page.goto("/");
  await page.getByRole("tab",{name:"Tiling browser"}).click();
  const shortcuts = new Map(JSON.parse(fs.readFileSync(new URL("../src/bend/generated/shortcuts.json",import.meta.url))).flat());
  for (const [label, axis] of [
    ["Split right","horizontal"],
    ["Split below","vertical"],
  ]) {
    await page.getByRole("button",{name:`Show ${label} shortcut`}).click();
    await expect.poll(async ()=>(await page.locator(".keycast kbd").allTextContents()).join("")).toBe(shortcuts.get(label));
    const input = page.getByLabel("Address or search");
    await expect(input).toHaveValue(/^https:\/\/atlas/);
    await expect(page.locator(`.canvas .split.${axis} .pane.active .pane-name`)).toHaveText("ARidge survey");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(page.getByRole("checkbox",{name:"Enable shortcuts"})).toHaveCount(0);
});
for (const transparency of ["no-preference", "reduce"]) test(`a live site navigates inside its pane and retains an external fallback (${transparency})`, async ({page, browserName}) => {
  test.skip(browserName !== "chromium" && transparency === "reduce", "Transparency emulation requires Chromium");
  if (browserName === "chromium") {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setEmulatedMedia", {features: [{name:"prefers-reduced-transparency", value:transparency}]});
  }
  const url = "https://live-site.example.test:8443/";
  await page.route(url+"**", route => route.fulfill({
    contentType:"text/html",
    body: route.request().url() === url ? '<a href="/next">Next page</a>' : '<h1>Second page</h1>',
  }));
  await page.goto("/");
  await page.getByRole("button",{name:"Address",exact:true}).click();
  await page.getByLabel("Address or search").fill(url);
  await page.keyboard.press("Enter");
  const site = page.frameLocator(".live-site iframe");
  const link = site.getByRole("link",{name:"Next page"});
  // Wait for the cross-origin surface to receive pointer input, not just for
  // its accessibility tree to be published by the renderer.
  try {
    await expect.poll(async () => {
      await link.hover();
      return link.evaluate(el => el.matches(":hover"));
    }).toBe(true);
  } catch (error) {
    // Distinguish a misplaced/obscured iframe from a renderer hover failure.
    const box = await link.boundingBox();
    if (box) {
      const hit = await page.evaluate(({x, y}) => {
        const el = document.elementFromPoint(x, y);
        return el ? { tag: el.tagName, className: el.className } : null;
      }, {x: box.x + box.width / 2, y: box.y + box.height / 2});
      console.error("Live site hover hit test:", JSON.stringify({box, hit}));
    }
    throw error;
  }
  await link.click();
  await expect(site.getByRole("heading")).toHaveText("Second page");
  await expect(page.getByRole("link",{name:/Open in new tab/})).toHaveAttribute("href",url);
});

test("tiling demos drag, highlight and drop live tabs, and AI chats about the result", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await page.getByRole("tab",{name:"Tiling browser"}).click();
  for (const [label,axis] of [["Split vertically","horizontal"],["Split horizontally","vertical"],["Join tabs","horizontal"]]) {
    await page.getByRole("button",{name:label}).click();
    await expect(page.locator(".demo-pointer")).toBeVisible();
    await expect(page.locator('.tabrow[data-placement="join"]')).toBeVisible();
    await expect(page.getByRole("status")).toHaveText(`${label} complete`);
    await expect(page.locator(`.canvas .split.${axis} .tree-leaf`)).toHaveCount(2);
  }
  await page.getByRole("tab",{name:"AI",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"Chat message"})).toBeVisible();
  await page.getByRole("button",{name:"Compare open panes"}).click();
  await expect(page.locator(".bubble.assistant").last()).toContainText("Ridge survey");
});

test("a divider drag crosses selectable text without selecting it", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button",{name:"Experiments"}).click();
  await page.getByRole("button",{name:/02 Split panes/}).click();
  const divider = page.getByRole("separator",{name:"Resize panes"});
  const text = page.locator(".canvas .web-pane .page-body").first();
  await expect(text).toHaveCSS("user-select","text");
  await page.keyboard.press("Tab");
  await divider.focus();
  await expect(divider).toBeFocused();
  await expect(divider).toHaveCSS("outline-style","none");
  await expect(page.locator(".pane-name span").first()).toHaveCSS("user-select","none");
  await divider.hover();
  const r = await divider.boundingBox(), initial = await divider.getAttribute("aria-valuenow");
  await page.mouse.down();
  await page.mouse.move(r.x+100,r.y+r.height*.7,{steps:6});
  await expect(text).toHaveCSS("user-select","none");
  await page.mouse.up();
  await expect(divider).toHaveCSS("outline-style","none");
  await expect(divider).not.toHaveAttribute("aria-valuenow",initial);
  await expect(text).toHaveCSS("user-select","text");
  expect(await page.evaluate(()=>getSelection().toString())).toBe("");
  const dragged = await divider.getAttribute("aria-valuenow");
  await divider.press("ArrowLeft");
  await expect(divider).not.toHaveAttribute("aria-valuenow",dragged);
  await expect(divider).toHaveCSS("outline-style","none");
});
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
test("dragging a background tab directly into the visible page paints and commits its edge", async ({page}) => {
  await page.goto("/");
  const row = page.locator('[data-tab-id="reading"] .tab-select');
  const a = await row.boundingBox(), r = await page.locator(".canvas .pane").boundingBox();
  await page.mouse.move(a.x+32,a.y+12);
  await page.mouse.down();
  await page.mouse.move(a.x+42,a.y+12);
  await expect(page.locator(".lifted-row")).toBeVisible();
  await page.mouse.move(r.x+r.width-30,r.y+r.height/2);
  const preview = page.locator(".canvas .drop-zone.right");
  await expect(preview).toBeVisible();
  expect((await preview.boundingBox()).width).toBeCloseTo(r.width/2-6,0);
  await page.mouse.up();
  await expect(page.locator(".canvas .pane")).toHaveCount(2);
  await expect(row).toHaveCount(0);
  await expect(preview).toHaveCount(0);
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
  await page.mouse.move(win.x + win.width + 12, win.y + win.height / 2);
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
test("leaving a join row or cancelling the drag prevents delayed tab selection", async ({page})=>{
  await page.goto('/');
  const win=page.locator('.browser'),source=page.locator('[data-tab-slot="field"]'),target=page.locator('[data-tab-slot="reading"]');
  await source.scrollIntoViewIfNeeded();
  for(const cancel of [false,true]){
    const a=await source.boundingBox(),b=await target.boundingBox();
    await page.mouse.move(a.x+45,a.y+a.height/2);await page.mouse.down();
    await page.mouse.move(b.x+45,b.y+b.height/2);
    await expect(target.locator('.tabrow')).toHaveAttribute('data-placement','join');
    if(cancel)await page.keyboard.press('Escape');
    else await page.mouse.move(b.x+45,b.y-2);
    await page.waitForTimeout(550);
    await expect(win).toHaveAttribute('data-tab','field');
    await page.keyboard.press('Escape');await page.mouse.up();
  }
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
  await splitRight(page);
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
  await page.locator(".browser").scrollIntoViewIfNeeded();
  await splitRight(page);
  const top = (await pane.boundingBox()).y;
  await page.getByRole("button",{name:"Hide sidebar",exact:true}).click();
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

test("sidebar toggle uses the native disc and foreground in both locations",async({page})=>{
  await page.goto("/");
  for(const name of ["Hide sidebar","Show sidebar"]){
    const button=page.getByRole("button",{name,exact:true}),icon=button.locator("svg");
    await page.mouse.move(0,0);
    await expect(icon).toHaveCSS("color","rgba(255, 255, 255, 0.62)");
    await button.hover();
    await expect(button).toHaveCSS("border-radius","50%");
    await expect(button).toHaveCSS("width","28px");
    await expect(button).toHaveCSS("height","28px");
    await expect(icon).toHaveCSS("color","rgb(255, 255, 255)");
    await button.click();
  }
});

test("an inactive long pane title uses the hidden toolbar’s width",async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  const url=`https://${"long-pane-title-".repeat(3)}example.test/`;
  await page.route(url,r=>r.fulfill({contentType:"text/html",body:"Title fixture"}));
  await page.goto("/");
  await page.getByRole("button",{name:"Address",exact:true}).click();
  const input=page.getByLabel("Address or search");await input.fill(url);await input.press("Enter");
  await splitRight(page);
  const pane=page.locator(".canvas .pane").first(),title=pane.locator(".pane-name");
  await page.mouse.move(0,0);await expect(pane.locator(".pane-tools button")).toHaveCount(0);
  const width=async()=>(await title.boundingBox()).width,rest=await width();
  await title.hover();await expect(pane.getByRole("button",{name:/Maximize pane/})).toBeVisible();
  expect(await width()).toBeLessThan(rest-24);await expect(pane).not.toHaveClass(/\bactive\b/);
  await page.mouse.move(0,0);await expect.poll(width).toBeCloseTo(rest,0);
});
test("address lookup, command split, drag and keyboard switching", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".browser")).toBeFocused();
  await expect(page.locator(".browser")).toHaveAttribute("data-key", "true");
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.keyboard.press("Meta+l");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button",{name:"Address",exact:true}).click();
  await page.getByLabel("Address or search").fill("What's New");
  await page.keyboard.press("Enter");
  await expect(page.locator(".nativepage h2")).toHaveText("What’s New");
  await page.getByRole("button",{name:"Commands",exact:true}).click();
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
  await page.getByRole("button",{name:"Recent tabs",exact:true}).click();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("dialog", { name: "Recent tabs" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".nativepage h2")).toHaveText("What’s New");
});
test("tab cycle highlights without selecting until commit",async({page})=>{
  await page.goto('/');const win=page.locator('.browser'),selected=await win.getAttribute('data-tab');
  const open=page.getByRole('button',{name:'Recent tabs',exact:true});await open.click();
  const dialog=page.getByRole('dialog',{name:'Recent tabs'}),row=dialog.locator('[aria-selected=true]');
  const first=await row.textContent();await page.keyboard.press('ArrowDown');await expect(row).not.toHaveText(first);
  await expect(win).toHaveAttribute('data-tab',selected);await page.keyboard.press('ArrowUp');await expect(row).toHaveText(first);
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(win).toHaveAttribute('data-tab',selected);
  await open.click();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await expect(dialog).toHaveCount(0);
  await expect(win).not.toHaveAttribute('data-tab',selected);
});
test("chat persists per tab; local film plays in the sidebar", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Experiments" }).click();
  await page.getByRole("button", { name: /03 Tab chat/ }).click();
  await page.getByLabel("Chat message").fill("Summarize this page");
  await page.getByLabel("Send message").click();
  await expect(page.locator(".bubble.assistant")).toHaveCount(2);
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  await expect(page.locator(".chat")).toHaveCount(0);
  await page.locator(".tab-select").first().click();
  await expect(page.locator(".bubble.assistant")).toHaveCount(2);
  await page.getByRole("button", { name: "Experiments" }).click();
  await page.getByRole("button", { name: /04 Mini-player/ }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(() => page.locator(".sidebar video").evaluate((v) => v.currentTime))
    .toBeGreaterThan(0.1);
  await expect
    .poll(() => page.locator(".sidebar video").evaluate((v) => v.duration))
    .toBeGreaterThan(7);
  await page.getByLabel("Video options").click();
  await page.getByRole("menuitem", { name: "Return Video to Tab" }).click();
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
  const mini=await page.locator('.tab-preview .preview-viewport').boundingBox(),canvas=await page.locator('.canvas .pane-layout').boundingBox();
  expect(mini.width/mini.height).toBeCloseTo(canvas.width/canvas.height,2);
  expect(mini.width).toBeLessThanOrEqual(310.1);expect(mini.height).toBeLessThanOrEqual(225.1);
  await favorite.click();
  await expect(
    page.getByRole("heading", { name: /North traverse/ }),
  ).toBeVisible();
});

test("the L favorite stays selected when its bottom link opens in a pane",async({page})=>{
  await page.goto('/');
  const tile=page.locator('.favorite-slot[data-url="bend://log"] button'),win=page.locator('.browser');
  await tile.click();await expect(tile).toHaveAttribute('aria-pressed','true');
  const tab=await win.getAttribute('data-tab'),source=await win.locator('.tree-leaf').getAttribute('data-pane');
  await win.locator('.nativepage .bookmarks button').last().click({button:'right'});
  await page.getByRole('menuitem',{name:'Open Link in New Pane'}).click();
  await expect(win.locator('.tree-leaf')).toHaveCount(2);
  await expect(win.locator('.tree-leaf:has(.pane.active)')).not.toHaveAttribute('data-pane',source);
  await expect(win).toHaveAttribute('data-tab',tab);await expect(tile).toHaveAttribute('aria-pressed','true');
  await expect(win.locator('.favorite-grid [aria-pressed=true]')).toHaveCount(1);
  await tile.click();await expect(win.locator('.tree-leaf:has(.pane.active)')).toHaveAttribute('data-pane',source);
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
  await page.locator(".browser").scrollIntoViewIfNeeded();
  await page.locator(".browser").focus();
  await splitRight(page);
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

for (const waitForPreview of [false, true])
  test(`pane title holds its insertion gap until exit, then joins on reentry (hover=${waitForPreview})`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.locator(".browser").focus();
    await splitRight(page);
    const handle = page.locator(".canvas .pane-name").last();
    await handle.hover();
    const source = await handle
      .locator("xpath=ancestor::*[@data-pane][1]")
      .getAttribute("data-pane");
    const target = page.locator('[data-tab-slot="reading"]'),
      row = target.locator(".tabrow"),
      radius = await row.evaluate((el) => getComputedStyle(el).borderRadius),
      r = await target.boundingBox(),
      x = r.x + r.width / 2;
    await page.mouse.down();
    await page.mouse.move(x, r.y + 1, { steps: 6 });
    await expect(row).toHaveCSS('--slots','1');
    await page.mouse.move(x, r.y + r.height / 2, { steps: 4 });
    await expect(row).toHaveCSS('--slots','1');
    await expect(row).not.toHaveAttribute('data-placement','join');
    await page.mouse.move(r.x+r.width+35,r.y+r.height/2);
    await page.mouse.move(x,r.y+r.height/2);
    await expect(target.locator(".tabrow")).toHaveAttribute(
      "data-placement",
      "join",
    );
    await expect(row).toHaveCSS("border-radius", radius);
    if (waitForPreview)
      await expect(page.locator(".browser")).toHaveAttribute(
        "data-tab",
        "reading",
      );
    await page.mouse.up();
    await expect(page.locator(".browser")).toHaveAttribute(
      "data-tab",
      "reading",
    );
    await expect(page.locator(".canvas .tree-leaf")).toHaveCount(2);
    await expect(page.locator(".canvas .tree-leaf").last()).toHaveAttribute(
      "data-pane",
      source,
    );
    await expect(page.locator("[data-tab-slot]")).toHaveCount(3);
  });

test("canceling a pane row hover before its timer fires preserves selection and layout", async ({page})=>{
  await page.goto("/");
  const win=page.locator(".browser");await win.focus();await splitRight(page);
  const owner=await win.getAttribute("data-tab");
  const panes=()=>win.locator(".canvas .tree-leaf").evaluateAll(nodes=>nodes.map(node=>node.dataset.pane));
  const before=await panes();
  await win.locator(".canvas .pane-name").last().hover();await page.mouse.down();
  const target=win.locator('[data-tab-slot="reading"]'),r=await target.boundingBox();
  await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
  await expect(target.locator(".tabrow")).toHaveAttribute("data-placement","join");
  await page.keyboard.press("Escape");await page.mouse.up();
  await expect(win).not.toHaveAttribute("data-drag-kind","pane");
  // Wait past native hover delivery, not just until pointerup cleanup.
  await page.waitForTimeout(500);
  await expect(win).toHaveAttribute("data-tab",owner);expect(await panes()).toEqual(before);
});

test("pane drag keeps the live preview and edge marker mounted between pointer moves", async ({
  page,
}) => {
  await page.goto("/");
  const win = page.locator(".browser");
  await win.scrollIntoViewIfNeeded();
  await win.focus();
  await splitRight(page);
  await page.locator(".canvas .pane-name").last().hover();
  const sidebar = await page.locator(".sidebar").boundingBox(),
    x = sidebar.x + 40,
    y = sidebar.y + sidebar.height - 40;
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  const preview = page.locator(".canvas [data-borrowed]");
  await expect(preview).toHaveCount(1);
  await preview.evaluate((el) => {
    window.borrowCount = 0;
    window.borrowChanges = new MutationObserver(
      (records) => (window.borrowCount += records.length),
    );
    window.borrowChanges.observe(el, {
      attributes: true,
      attributeFilter: ["data-borrowed"],
    });
  });
  await page.mouse.move(x + 30, y - 5, { steps: 12 });
  expect(await page.evaluate(() => window.borrowCount)).toBe(0);
  const canvas = await page.locator(".canvas").boundingBox(),
    cx = canvas.x + 40,
    cy = canvas.y + canvas.height / 2;
  await page.mouse.move(cx, cy);
  const marker = page.locator(".canvas .drop-zone.left");
  await expect(marker).toBeVisible();
  await marker.evaluate((el) => {
    window.markerRemovals = 0;
    new MutationObserver((records) => {
      window.markerRemovals += records.filter((r) =>
        [...r.removedNodes].includes(el),
      ).length;
    }).observe(el.parentElement, { childList: true });
  });
  await page.mouse.move(cx + 20, cy + 4, { steps: 12 });
  expect(await page.evaluate(() => window.markerRemovals)).toBe(0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(
    page.locator(".canvas [data-borrowed],.canvas .drop-zone"),
  ).toHaveCount(0);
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

test("sidebar and chat resize on an invisible drag handle", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await page.getByRole("tab",{name:"AI",exact:true}).click();
  for (const side of ["sidebar", "chat"]) {
    const strip = page.getByRole("separator", { name: `Resize ${side}` });
    await strip.hover();
    const box = await strip.boundingBox();
    const width = async () =>
      (await page.locator(`.${side}-slot`).boundingBox()).width;
    const before = await width();
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + 35);
    await expect
      .poll(width)
      [side === "sidebar" ? "toBeGreaterThan" : "toBeLessThan"](before);
    await expect(strip).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    expect(
      await strip.evaluate((el) => getComputedStyle(el, "::before").content),
    ).toBe("none");
    await page.keyboard.press("Escape");
    await expect.poll(width).toBe(before);
    await page.mouse.move(box.x + 60, box.y + 35);
    await page.mouse.up();
    expect(await width()).toBe(before);
  }
});

test("tab and domain menus act on their own targets", async ({ page }) => {
  await page.goto("/");
  const row = page.getByRole("button", { name: "Reading list", exact: true });
  await row.focus();
  await row.press("Shift+F10");
  await expect(page.getByRole("menu", { name: "Tab actions" })).toBeVisible();
  await page.keyboard.type("dup");
  await expect(page.getByRole("menuitem", { name: "Duplicate tab" })).toBeFocused();
  await page.keyboard.press("Escape");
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
  await expect(
    page.getByRole("menu", { name: "Website permissions" }).locator("strong"),
  ).toHaveCSS("letter-spacing", "normal");
  await page.getByRole("menuitem", { name: "Camera" }).hover();
  await page.getByRole("menuitemradio", { name: "Block" }).click();
  await site.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Camera" }).hover();
  await expect(
    page.getByRole("menuitemradio", { name: "Block" }),
  ).toBeChecked();
});

test("reflected sidebar row exposes its second control on keyboard focus and Option-click pins without selecting", async ({page}) => {
  await page.goto("/");
  const row = page.locator(".tabrow[data-tab-id=reading]");
  const select = row.locator(".tab-select");
  await page.mouse.move(0,0);
  await expect(row.getByRole("button",{name:"Close tab",exact:true})).toHaveCount(0);
  await select.focus();
  await page.keyboard.press("Tab");
  await expect(row.getByRole("button",{name:"Close tab",exact:true})).toBeFocused();
  await select.click({modifiers:["Alt"]});
  await expect(row).not.toHaveClass(/selected/);
  const unpin = row.getByRole("button",{name:"Unpin tab",exact:true});
  await expect(unpin).toBeVisible();
  await unpin.press("Enter");
  await expect(row).not.toHaveClass(/pinned/);
  await select.press("Enter");
  await expect(select).toHaveAttribute("aria-current","page");
});

test("pinning a tab pins every pane; each header can unpin its own pane", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await splitRight(page);
  const row = page.locator("[data-tab-id=field]");
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin tab", exact: true }).click();
  const pins = page
    .locator(".canvas")
    .getByRole("button", { name: "Unpin pane" });
  await expect(pins).toHaveCount(2);
  await expect(pins.first().locator("svg")).toHaveCSS(
    "color",
    "rgb(10, 132, 255)",
  );
  await pins.first().click();
  await expect(pins).toHaveCount(1);
  await expect(row.getByRole("button", { name: "Unpin tab" })).toHaveCount(1);
  await page
    .locator(".canvas")
    .getByRole("button", { name: "Close pane" })
    .click();
  await expect(page.locator(".canvas .tree-leaf")).toHaveCount(1);
  await expect(pins).toHaveCount(1);
  await pins.click();
  await expect(row.getByRole("button", { name: "Unpin tab" })).toHaveCount(0);
});

test("reflected pane toolbar returns a navigated pinned pane to its own address", async ({page}) => {
  await page.goto("/");
  const pane = page.locator(".canvas .pane");
  const row = page.locator("[data-tab-id=field]");
  await row.click({button:"right"});
  await page.getByRole("menuitem", {name:"Pin tab",exact:true}).click();
  const title = await pane.locator(".pane-name").getAttribute("aria-label");
  const restore = pane.getByRole("button", {name:"Return to Pinned URL"});
  await expect(restore).toHaveCount(0);
  await page.getByRole("button",{name:"Address",exact:true}).click();
  await page.getByLabel("Address or search").fill("What's New");
  await page.keyboard.press("Enter");
  await expect(pane.locator(".nativepage h2")).toHaveText("What’s New");
  await expect(pane.getByRole("button",{name:/^Reload/})).toBeDisabled();
  await restore.click();
  await expect(pane.locator(".pane-name")).toHaveAttribute("aria-label",title);
  await expect(restore).toHaveCount(0);
  await expect(pane.getByRole("button",{name:/^Back/})).toBeDisabled();
});

test("the workspace suppresses browser menus, including inside its publication", async ({
  page,
}) => {
  await page.goto("/");
  const canceled = (locator) =>
    locator.evaluate(
      (el) =>
        !el.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
        ),
    );
  for (const selector of [".stage", ".pane-head", ".demo-access button"])
    expect(await canceled(page.locator(selector).first())).toBe(true);
  expect(await canceled(page.locator("body"))).toBe(false);
  await page.locator("[data-tab-id=reading] .tab-select").click();
  const heading = page
    .frameLocator(".sample-webview")
    .getByRole("heading")
    .first();
  expect(await canceled(heading)).toBe(true);
  await page.locator("[data-tab-id=reading]").click({ button: "right" });
  await expect(page.getByRole("menu", { name: "Tab actions" })).toBeVisible();
});

test("chat replaces clipped panes with a reachable native recovery action", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Experiments" }).click();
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

test("repeated visits rank a host first until a history choice promotes its competitor", async ({page}) => {
  const a="https://rank-a.example/", b="https://rank-b.example/";
  for(const url of [a,b]) await page.route(url,route=>route.fulfill({contentType:"text/html",body:"Ranking fixture"}));
  await page.goto("/");
  const address=page.getByRole("button",{name:"Address",exact:true}), input=page.getByLabel("Address or search");
  for(const [i,url] of [a,a,a,b].entries()) {
    await page.clock.setFixedTime(new Date(1800000000000+i*60000));
    await address.click(); await input.fill(url); await input.press("Enter");
    await expect(input).not.toBeVisible();
  }
  await address.click(); await input.fill("rank");
  await expect(page.getByRole("option",{selected:true})).toContainText("rank-a.example");
  await page.getByRole("option").filter({hasText:"rank-b.example"}).click();
  await address.click(); await input.fill("rank");
  await expect(page.getByRole("option",{selected:true})).toContainText("rank-b.example");
  // A longer, unlearned query still prefers A's three actual visits.
  await input.fill("rank-");
  await expect(page.getByRole("option",{selected:true})).toContainText("rank-a.example");
});

test("Enter opens the exact path component ahead of a more recent prefix", async ({page}) => {
  const exact="https://github.com/1st1/jit", newer=exact+"-lat";
  await page.route("https://github.com/**",route=>route.fulfill({contentType:"text/html",body:"Path ranking fixture"}));
  await page.goto("/");
  const address=page.getByRole("button",{name:"Address",exact:true}), input=page.getByLabel("Address or search");
  for(const url of [exact,newer]){
    await address.click(); await input.fill(url); await input.press("Enter");
    await expect(page.locator(`iframe[src="${url}"]`)).toBeVisible();
  }
  await address.click(); await input.fill("github/jit");
  await expect(input).toHaveValue("github/jit");
  await input.press("Enter");
  await expect(page.locator(`iframe[src="${exact}"]`)).toBeVisible();
});

test("address Enter follows native selection and respects deletion of an inline completion", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button",{name:"Address",exact:true}).click();
  const input=page.getByLabel("Address or search");
  await expect(page.getByRole("option",{selected:true})).toHaveCount(0);
  await input.pressSequentially("at");
  await expect(input).toHaveValue("atlas.example/ridge");
  expect(await input.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd))).toBe("las.example/ridge");
  await input.press("Backspace");
  await expect(input).toHaveValue("at");
  await expect(page.getByRole("option",{selected:true})).toContainText("Search for");
  await input.fill("localhost:8080");
  await expect(page.getByRole("option",{selected:true})).toContainText("Visit localhost:8080");
  await input.fill("atlas.example");
  await expect(page.getByRole("option",{selected:true})).toContainText("Search for");
  await input.fill("bend://unknown");
  await input.press("Enter");
  await expect(input).toBeVisible();
  await input.fill("rdg");
  await expect(page.getByRole("option",{selected:true})).toContainText("Ridge survey");
  await input.press("Enter");
  await expect(page.locator(".pane.active .pane-name")).toContainText("Ridge survey");
});

test("ordinary pane loses its web history when crossing the built-in boundary",async({page})=>{
  await page.goto('/');
  const commands=page.getByRole('button',{name:'Commands',exact:true});
  async function command(query){await commands.click();await page.getByLabel('Filter commands').fill(query);return page.getByRole('option').first()}
  async function navigate(url){await page.getByRole('button',{name:'Address',exact:true}).click();
    const address=page.getByLabel('Address or search');await address.fill(url);await address.press('Enter')}
  const pane=page.locator('.pane.active'),back=pane.getByRole('button',{name:/^Back/}),forward=pane.getByRole('button',{name:/^Forward/});
  await navigate('https://field.example/notes');await expect(back).toBeDisabled();
  await navigate('https://atlas.example/ridge');await expect(back).toBeEnabled();await back.click();
  await expect(pane.locator('.pane-name')).toContainText('Field notes');await forward.click();
  await expect(pane.locator('.pane-name')).toContainText('Ridge survey');
  await navigate('bend://history');await expect(back).toBeDisabled();await expect(forward).toBeDisabled();
  await navigate('https://field.example/library');await expect(back).toBeDisabled();await expect(forward).toBeDisabled();
  await expect(await command('Forward')).toBeDisabled();
});

test("panel arrows stop at the list edge and can restore the typed address", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button",{name:"Commands",exact:true}).click();
  const filter=page.getByLabel("Filter commands");
  await filter.fill("Split");
  const options=page.locator('[role=option]:enabled');
  expect(await options.count()).toBeGreaterThan(1);
  for(let i=0,n=await options.count();i<=n;i++) await filter.press("ArrowDown");
  await expect(options.last()).toHaveAttribute("aria-selected","true");
  await filter.press("Escape");
  await page.getByRole("button",{name:"Address",exact:true}).click();
  const input=page.getByLabel("Address or search");
  await input.fill("rdg");
  await input.press("ArrowUp");
  await expect(page.getByRole("option",{selected:true})).toHaveCount(0);
  await expect(input).toHaveValue("rdg");
  await input.press("ArrowDown");
  await expect(input).toHaveValue("https://atlas.example/ridge");
  await input.press("ArrowUp");
  await expect(input).toHaveValue("rdg");
});

test("Back from a link tab returns to its opener; favorite address entry preserves its page", async ({page}) => {
  await page.goto("/");
  const favorite=page.getByRole("button",{name:"Favorite: Hacker Notes"});
  await favorite.click();
  await page.getByRole("link",{name:/contour map/}).click({modifiers:["Meta","Shift"]});
  await expect(favorite).toHaveAttribute("aria-pressed","true");
  const child=page.locator(".tab-select").filter({hasText:"Ridge survey"});
  await child.click();
  await page.locator(".canvas").getByRole("button",{name:/^Back/}).click();
  await expect(child).toHaveCount(0);
  await expect(favorite).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Address",exact:true}).click();
  const field=page.getByLabel("Address or search");
  await field.fill("bend://guide");
  await field.press("Enter");
  await expect(favorite).toHaveAttribute("aria-pressed","false");
  await favorite.click();
  await expect(page.getByRole("heading",{name:"Hacker Notes"})).toBeVisible();
});

test("address and command rows emphasize matched text, not chrome selection", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".browser").focus();
  await page.getByRole("button",{name:"Address",exact:true}).click();
  const address = page.getByLabel("Address or search");
  await address.fill("ri");
  const option = page.getByRole("option").filter({ hasText: "Ridge survey" });
  await expect(option.locator("strong mark")).toHaveText("Ri");
  await expect(option.locator("small mark")).toHaveText("ri");
  await expect(option).toHaveCSS("user-select", "none");
  await expect(address).toHaveCSS("user-select", "text");
  await address.fill("rdg");
  await expect(option.locator("strong mark")).toHaveText(["R","dg"]);
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Commands",exact:true}).click();
  await page.getByLabel("Filter commands").fill("split");
  await expect(
    page.getByRole("option").first().locator("strong mark"),
  ).toHaveText(/split/i);
  await page.getByLabel("Filter commands").fill("Print");
  await expect(page.getByRole("option").filter({hasText:"Print…"})).toBeDisabled();
});

test('playground link menu opens a background tab or adjacent pane and disables new windows', async ({page})=>{
  await page.goto('/');
  await page.locator('[data-tab-id=reading] .tab-select').click();
  const source=page.frameLocator('.sample-webview').getByRole('link',{name:/Ridge survey/});
  const menu=page.getByRole('menu',{name:'Link actions'});
  await source.click({button:'right'});
  await expect(menu.getByRole('menuitem')).toHaveText(['Open Link in New Tab','Open Link in New Pane','Open Link in New Window']);
  await expect(menu.getByRole('menuitem',{name:'Open Link in New Window'})).toBeDisabled();
  await expect(menu).toHaveCSS('border-top-width','0px');
  const paneItem=menu.getByRole('menuitem',{name:'Open Link in New Pane'});
  await paneItem.hover();
  await expect(paneItem).toHaveCSS('background-color','rgb(18, 101, 199)');
  await menu.getByRole('menuitem',{name:'Open Link in New Window'}).hover();
  for(const item of await menu.getByRole('menuitem').all())
    await expect(item).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await page.keyboard.press('ArrowUp');
  await expect(menu.locator('button:focus')).toHaveCSS('background-color','rgb(18, 101, 199)');
  await menu.getByRole('menuitem',{name:'Open Link in New Tab'}).click();
  await expect(page.locator('.tabrow')).toHaveCount(4);
  await expect(page.locator('[data-tab-id=reading] .tab-select')).toHaveAttribute('aria-current','page');
  await source.press('Shift+F10');await menu.getByRole('menuitem',{name:'Open Link in New Pane'}).click();
  await expect(page.locator('.canvas .pane')).toHaveCount(2);
  await expect(page.locator('.pane.active h2')).toContainText('North traverse');
});

test('the playground window stays key while focus moves to controls or the host loses focus',async({page})=>{
  await page.goto('/');
  const win=page.getByRole('region',{name:'Bend demo window'}), address=page.getByRole('button',{name:'Address',exact:true});
  await address.focus();await expect(address).toBeFocused();
  await page.evaluate(()=>{Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false});window.dispatchEvent(new Event('blur'))});
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await expect(win).toHaveAttribute('data-key','true');
  await page.locator('.stage').click({position:{x:2,y:2}});
  await expect(win).toBeFocused();
});

for(const reducedMotion of ['reduce','no-preference']) test(`cinema follows real splits and returns to the wide shot (${reducedMotion})`,async({page})=>{
  await page.emulateMedia({reducedMotion});
  if(reducedMotion==='reduce')await page.setViewportSize({width:390,height:844});
  await page.goto('/?cinema');
  const panes=page.locator('.cinema-window .tree-leaf'),rig=page.locator('.cinema-rig');
  await page.getByRole('button',{name:'Play sequence'}).click();
  await expect(panes).toHaveCount(2);await expect(panes).toHaveCount(3);
  await expect(page.getByRole('button',{name:/Wide/})).toHaveAttribute('aria-current','step');
  await expect(page.locator('.cinema-window [data-clipped]')).toHaveCount(0);
  if(reducedMotion==='reduce')await expect(rig).toHaveCSS('transform','none');
  else await expect(rig).toHaveCSS('transform',/^matrix3d/);
  await page.getByRole('button',{name:'Play sequence'}).click();await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Play sequence'})).toBeVisible();
  await expect(panes).toHaveCount(1);
});
