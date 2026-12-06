import { PNG } from "pngjs";

// Compare decoded pixels, not PNG compression, metadata, or an average score.
export async function compareFrame(info, name, actual, reference) {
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
  if (!different) return null;
  await info.attach(`${name}-difference-4x`, {
    body: PNG.sync.write(diff),
    contentType: "image/png",
  });
  return `${name}: ${different}/${a.width * a.height} pixels differ, peak channel error ${peak}`;
}
