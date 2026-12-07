import { PNG } from "pngjs";

// Compare decoded pixels, not PNG compression, metadata, or an average score.
export async function compareFrame(info, name, actual, reference, inspect) {
  await info.attach(`${name}-react`, {
    body: actual,
    contentType: "image/png",
  });
  if (!reference)
    return `${name}: missing Swift reference; run npm run references on the capture Mac`;
  await info.attach(`${name}-swift`, {
    body: reference,
    contentType: "image/png",
  });
  const a = PNG.sync.read(actual),
    b = PNG.sync.read(reference);
  if (a.width !== b.width || a.height !== b.height)
    return `${name}: React ${a.width}×${a.height}, Swift ${b.width}×${b.height}`;
  const diff = new PNG({ width: a.width, height: a.height });
  let different = 0,
    peak = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let worst = 0;
    for (let c = 0; c < 4; c++) {
      const d = Math.abs(a.data[i + c] - b.data[i + c]);
      worst = Math.max(worst, d);
      if (c < 3) diff.data[i + c] = Math.min(255, 4 * d);
    }
    diff.data[i + 3] = 255;
    if (worst) {
      different++;
      peak = Math.max(peak, worst);
    }
  }
  if (different)
    await info.attach(`${name}-difference-4x`, {
      body: PNG.sync.write(diff),
      contentType: "image/png",
    });
  await inspect?.(a, b);
  return different
    ? `${name}: ${different}/${a.width * a.height} pixels differ, peak channel error ${peak}`
    : null;
}

// Diagnostic only; the gate is exact RGBA. Bounds come from the live DOM
// in points, so moving a tab or changing a gutter cannot stale a region.
export function regionRGB(a, b, [x, y, width, height]) {
  let sum = 0,
    count = 0;
  for (
    let j = Math.max(0, Math.round(2 * y));
    j < Math.min(a.height, Math.round(2 * (y + height)));
    j++
  ) {
    for (
      let i = Math.max(0, Math.round(2 * x));
      i < Math.min(a.width, Math.round(2 * (x + width)));
      i++, count++
    ) {
      const k = 4 * (j * a.width + i);
      for (let c = 0; c < 3; c++)
        sum += Math.abs(a.data[k + c] - b.data[k + c]);
    }
  }
  return count ? Number((sum / (3 * count)).toFixed(3)) : null;
}
