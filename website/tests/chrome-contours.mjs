import { expect } from "@playwright/test";

// Compare the silhouettes in physical pixels, independently of the expansive
// flat fills. Scan away from the tangent (the first raster line is antialiased).
// At 2×, a two-pixel discrepancy is one macOS point.
export function checkContours(native, web, scene) {
  const scan = (im, x, y, dx, dy, limit, inside) => {
    for (let i = 0; i < limit; i++) {
      const k = 4 * ((y + i * dy) * im.width + x + i * dx);
      if (inside(im.data[k], im.data[k + 1], im.data[k + 2])) return i;
    }
    return limit;
  };
  function compare(label, samples, maxError, meanError) {
    const errors = samples.map((args) =>
      Math.abs(scan(native, ...args) - scan(web, ...args)),
    );
    expect
      .soft(Math.max(...errors), label + " worst displacement (device px)")
      .toBeLessThanOrEqual(maxError);
    expect
      .soft(
        errors.reduce((a, b) => a + b, 0) / errors.length,
        label + " mean displacement (device px)",
      )
      .toBeLessThanOrEqual(meanError);
  }
  if (scene === "opaque") {
    for (const right of [false, true])
      for (const bottom of [false, true]) {
        const dx = right ? -1 : 1,
          dy = bottom ? -1 : 1,
          x = right ? native.width - 1 : 0,
          y = bottom ? native.height - 1 : 0;
        const samples = [];
        for (let i = 3; i <= 60; i++) {
          samples.push([
            x,
            y + i * dy,
            dx,
            0,
            80,
            (r, g, b) => Math.max(r, g, b) < 15,
          ]);
          samples.push([
            x + i * dx,
            y,
            0,
            dy,
            80,
            (r, g, b) => Math.max(r, g, b) < 15,
          ]);
        }
        compare(
          `window ${right ? "right" : "left"}/${bottom ? "bottom" : "top"}`,
          samples,
          2,
          1,
        );
      }
    for (const right of [false, true]) {
      const samples = [];
      for (let i = 2; i <= 20; i++)
        samples.push([
          right ? native.width - 13 : 512,
          12 + i,
          right ? -1 : 1,
          0,
          30,
          (r, g, b) =>
            r >= 38 && r <= 62 && Math.max(r, g, b) - Math.min(r, g, b) < 5,
        ]);
      compare("solid pane header corner", samples, 2, 1);
    }
    // First tab is selected in the opaque scene. Its neutral pill ranges
    // from black (sidebar) to #171717 (selection), independent of wallpaper.
    const samples = [];
    for (let y = 242; y < 307; y++)
      for (const right of [false, true])
        samples.push([
          right ? 491 : 20,
          y,
          right ? -1 : 1,
          0,
          40,
          (r) => r >= 12,
        ]);
    compare("selected tab capsule", samples, 2, 1);
  } else if (scene === "wallpaper") {
    for (const right of [false, true]) {
      const samples = [];
      for (let i = 1; i <= 20; i++)
        samples.push([
          right ? native.width - 13 : 512,
          1227 - i,
          right ? -1 : 1,
          0,
          32,
          (r, g, b) => r > 220 && g > 220 && b > 200,
        ]);
      compare("webpage bottom corner", samples, 2, 1);
    }
  }
}
