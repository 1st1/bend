import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";

// These tests exercise the translucent material even when the host uses
// Reduce Transparency. Other tests can still exercise the system preference.
async function useTranslucentMaterial(page, browserName) {
  if (browserName !== "chromium") return;
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "no-preference" }],
  });
}

test("a wheel gesture stays in the pane when the reading list reaches its boundary", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Reading list", exact: true }).click();
  // Give escaped wheel deltas a real scrollable ancestor and a control gutter.
  await page.addStyleTag({ content: `
    .browser {height:400px}
    .canvas-scroll {overflow:auto;padding-right:30px}
    .canvas-scroll::after {content:"";display:block;height:600px}
  ` });
  const canvas = page.locator(".canvas-scroll");
  const sheet = page.frameLocator(".sample-webview").locator("html");
  await page.locator("iframe.sample-webview").hover();
  await page.mouse.wheel(0, 160);
  await expect.poll(() => sheet.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await sheet.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.mouse.wheel(0, 300);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await canvas.evaluate(el => el.scrollTop)).toBe(0);
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => canvas.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
});
test("scrolling page colors pass beneath the stationary glass toolbar", async ({
  page, browserName,
}, info) => {
  await useTranslucentMaterial(page, browserName);
  await page.goto("/");
  await page.addStyleTag({ content: ".browser{height:400px;width:1000px}" });
  await page.locator(".tab-select").filter({ hasText: "Reading list" }).click();
  const sheet = page.frameLocator(".sample-webview").locator("html");
  await expect(sheet.getByRole("heading")).toBeVisible();
  const header = page.locator(".pane-head");
  await header.scrollIntoViewIfNeeded();
  const bounds = await header.boundingBox();
  const rail = page.locator(".pane-scroll-rail");
  await expect(rail).toBeVisible();
  expect((await rail.boundingBox()).y).toBeCloseTo(bounds.y + bounds.height, 1);
  const sample = async () => {
    const image = PNG.sync.read(await header.screenshot());
    // Sample the unoccupied middle of the header, away from icons and text.
    return image.data[
      4 *
        (Math.floor(image.height / 2) * image.width +
          Math.floor(image.width / 2))
    ];
  };
  const before = await sample();
  expect(
    await sheet.evaluate((el) => {
      el.scrollTop = 160;
      return el.scrollTop;
    }),
  ).toBeGreaterThan(40);
  await expect.poll(sample).toBeGreaterThan(before + 15);
  await expect
    .poll(() => rail.evaluate((el) => el.scrollTop))
    .toBe(await sheet.evaluate((el) => el.scrollTop));
  await rail.evaluate((el) => (el.scrollTop = 75));
  await expect.poll(() => sheet.evaluate((el) => el.scrollTop)).toBe(75);
  expect(await header.boundingBox()).toEqual(bounds);
  await page.screenshot({
    path: info.outputPath("scrolled-corner.png"),
    clip: {
      x: bounds.x + bounds.width - 85,
      y: bounds.y - 12,
      width: 98,
      height: 72,
    },
  });
  // A separately rounded toolbar can expose a sliver of the bright page
  // inside the pane's continuous clip. Neither corner should be brighter
  // than the brightest pixel of the unobstructed header rim on the same row.
  await sheet.evaluate((el) => {
    el.ownerDocument.body.style.background = "white";
    for (const child of el.ownerDocument.body.children)
      child.style.visibility = "hidden";
  });
  await page.addStyleTag({
    content:
      ".stage{position:fixed;inset:0 auto auto 0;padding:20px;z-index:10}.browser{background:#333!important}",
  });
  const shot = PNG.sync.read(await header.screenshot());
  const red = (x, y) => shot.data[4 * (y * shot.width + x)];
  const radius = Math.ceil((12 * shot.width) / bounds.width);
  let excess = 0;
  for (let y = 0; y < radius; y++) {
    const rim = Math.max(
      ...Array.from({ length: radius }, (_, x) =>
        red(Math.floor(shot.width / 2) + x, y),
      ),
    );
    for (let x = 0; x < radius; x++)
      excess = Math.max(
        excess,
        red(x, y) - rim,
        red(shot.width - 1 - x, y) - rim,
      );
  }
  expect(
    excess,
    "bright content leaking around the header corners",
  ).toBeLessThanOrEqual(8);
});

test('titlebar glass draft tunes two full-height blur layers and exports the visible settings',async({page,browserName})=>{
  await useTranslucentMaterial(page,browserName);
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copiedGlass=s}}));
  await page.goto('/?titlebarGlass');
  const toggle=page.getByRole('button',{name:/Titlebar glass/});await toggle.click();
  await page.getByRole('button',{name:'Open field notes'}).click();
  const strong=page.getByRole('slider',{name:'Strong blur',exact:true}), light=page.getByRole('slider',{name:'Light blur',exact:true});
  const header=page.locator('.pane.active .pane-head');
  await page.addStyleTag({content:'.web-pane .page-body::before{background:repeating-linear-gradient(to right,#000 0 10px,#fff 10px 20px)}'});
  async function contrast(y){const im=PNG.sync.read(await header.screenshot({scale:'css'}));const samples=[];
    for(let x=150;x<230;x++)samples.push(im.data[4*(y*im.width+x)]);return Math.max(...samples)-Math.min(...samples)}
  await light.press('Home');await strong.press('Home');const clear=await contrast(9);
  await strong.press('End');await expect(strong).toHaveValue('60');
  // On this macOS runner only headless Chromium actually composites backdrop
  // filters (even a standalone blur over stripes is unfiltered in the other two).
  if(browserName==='chromium'){expect(await contrast(9)).toBeLessThan(clear-30);expect(await contrast(36)).toBeLessThan(30)}
  const filters=()=>header.evaluate(el=>['::before','::after'].map(k=>getComputedStyle(el,k).backdropFilter));
  expect(await filters()).toEqual([expect.stringContaining('blur(60px)'),expect.stringContaining('blur(0px)')]);
  const topOpacity=page.getByRole('slider',{name:'Strong blur opacity'}),bottomOpacity=page.getByRole('slider',{name:'Light blur opacity'});
  await light.press('End');await topOpacity.press('Home');
  if(browserName==='chromium'){expect(await contrast(9)).toBeLessThan(30);expect(await contrast(36)).toBeLessThan(30)}
  const solo=page.getByRole('button',{name:'Solo light blur'});
  await solo.click();
  if(browserName==='chromium'){
    expect(await contrast(9)).toBeLessThan(30);
    await light.press('Home');expect(await contrast(9)).toBeGreaterThan(clear-10);await light.press('End');
  }
  await solo.click();
  await bottomOpacity.press('Home');await topOpacity.press('End');
  if(browserName==='chromium'){expect(await contrast(9)).toBeLessThan(clear-30);expect(await contrast(36)).toBeLessThan(30)}
  await bottomOpacity.press('End');await light.press('Home');
  await page.addStyleTag({content:'.web-pane .page-body::before{background:#eb4136}'});
  async function pixel(){const im=PNG.sync.read(await header.screenshot({scale:'css'}));const i=4*(36*im.width+175);return [...im.data.slice(i,i+3)]}
  const tinted=await pixel();expect(tinted[0]-tinted[2]).toBeGreaterThan(30);
  await page.getByRole('slider',{name:'Backdrop saturation'}).press('Home');
  const gray=await pixel();if(browserName==='chromium')expect(Math.max(...gray)-Math.min(...gray)).toBeLessThan(8);
  await page.getByRole('slider',{name:'Backdrop brightness'}).press('Home');
  if(browserName==='chromium')expect((await pixel())[0]).toBeLessThan(gray[0]-15);
  for(const filter of await filters())expect(filter).toMatch(/saturate\(0%?\) brightness\(0%?\)/);
  await topOpacity.press('Home');await bottomOpacity.press('ArrowLeft');
  await page.getByRole('button',{name:'Copy settings'}).click();const recipe=await page.evaluate(()=>JSON.parse(window.copiedGlass));
  expect(recipe).toMatchObject({material:'bend-pane-titlebar',version:2,strongBlur:60,strongOpacity:0,lightBlur:0,lightOpacity:99,saturation:0,brightness:0,ridgeWidth:1});
  await page.getByRole('button',{name:'Show original'}).click();await expect(page.locator('.browser')).not.toHaveAttribute('data-glass-lab','');
  expect((await filters())[0]).toContain('saturate(1.44)');
  await page.reload();expect((await filters())[0]).toContain('blur(60px)');await toggle.click();await expect(strong).toHaveValue('60');await expect(light).toHaveValue('0');
  await page.getByRole('button',{name:'Reset',exact:true}).click();await expect(strong).toHaveValue('60');await expect(topOpacity).toHaveValue('87');
});

test('tab handle draft follows selection, compares against the original and exports edge values',async({page})=>{
  await page.addInitScript(()=>{localStorage.setItem('bend.tab-handle.v1',JSON.stringify({topGlow:17,bottomGlow:17}));Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.handleJSON=s}})});
  await page.goto('/');
  const row=page.locator('.sidebar .tabrow.selected');
  const shadow=()=>row.evaluate(el=>getComputedStyle(el).boxShadow);
  const baseline=await shadow();
  await page.getByRole('button',{name:/Tab handles/}).click();
  const left=page.getByRole('slider',{name:'Horizontal highlight'});await left.press('End');
  const draft=await shadow();expect(draft).not.toEqual(baseline);
  const preview=page.locator('.handle-swatch'),glow=page.getByRole('slider',{name:'Outer glow'});
  await glow.focus();await glow.press('End');await expect(glow).toBeFocused();
  await expect(preview).toBeInViewport({ratio:1});await expect(preview).toHaveText(await row.locator('.tab-title').innerText());
  expect(await preview.evaluate(el=>getComputedStyle(el).boxShadow)).toBe(await shadow());
  expect(await shadow()).not.toBe(draft);await glow.press('Home');
  await page.locator('.tabrow:not(.selected) .tab-select').first().click();expect(await shadow()).toBe(draft);
  await page.getByRole('button',{name:'Show original'}).click();expect(await shadow()).toBe(baseline);
  await page.locator('.favorite-grid button').first().click();
  const favorite=page.locator('.favorite-grid .chosen');
  const favoriteShadow=()=>favorite.evaluate(el=>getComputedStyle(el).boxShadow);
  expect(await favoriteShadow()).toBe(baseline);
  await page.getByRole('button',{name:'Show draft'}).click();expect(await favoriteShadow()).toBe(draft);
  await page.getByRole('button',{name:'Copy settings'}).click();expect(await page.evaluate(()=>JSON.parse(window.handleJSON))).toMatchObject({material:'bend-tab-handle',version:2,horizontalHighlight:100,verticalGlow:17});
  await page.reload();await page.getByRole('button',{name:/Tab handles/}).click();await expect(left).toHaveValue('100');
});
