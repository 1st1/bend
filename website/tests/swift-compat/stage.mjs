// Match the native 1000×620 pt frame at an integral device-pixel origin.
// Pass wallpaper to include the same 60 pt of desktop outside the window.
export async function frameWorkspace(page, wallpaper = false) {
  const pad = wallpaper ? 60 : 0;
  await page.addStyleTag({
    content: `
    .stage{position:fixed;inset:0 auto auto 0;z-index:100;padding:${pad}px;border-radius:0;
      width:${1000 + 2 * pad}px;height:${620 + 2 * pad}px;background:rgb(82,92,99)}
    .stage-grain{display:${wallpaper ? "block" : "none"}}.browser{width:1000px;height:620px}
  `,
  });
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  return (options = {}) =>
    page.screenshot({
      ...options,
      clip: { x: pad, y: pad, width: 1000, height: 620 },
    });
}
