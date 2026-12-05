// Record the original artwork as a playable, self-contained eight-second study.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.BEND_BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage();
  const svg = await fs.readFile(
    new URL("../public/ridge.svg", import.meta.url),
    "utf8",
  );
  const bytes = await page.evaluate(async (svg) => {
    const img = new Image();
    img.src = "data:image/svg+xml;base64," + btoa(svg);
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 720;
    c.height = 300;
    const ctx = c.getContext("2d");
    const stream = c.captureStream(24),
      rec = new MediaRecorder(stream, {
        mimeType: "video/webm;codecs=vp9",
        videoBitsPerSecond: 600000,
      });
    const chunks = [];
    const done = new Promise(
      (resolve) => (rec.onstop = () => resolve(new Blob(chunks))),
    );
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.start();
    await new Promise((resolve) => {
      const start = performance.now();
      function draw(now) {
        const t = Math.min(1, (now - start) / 8000),
          s = 1 + (0.09 * (1 - Math.cos(t * Math.PI * 2))) / 2;
        ctx.drawImage(
          img,
          (720 - 720 * s) * 0.65,
          (300 - 300 * s) * 0.4,
          720 * s,
          300 * s,
        );
        if (t < 1) requestAnimationFrame(draw);
        else resolve();
      }
      draw(start);
    });
    rec.stop();
    return Array.from(new Uint8Array(await (await done).arrayBuffer()));
  }, svg);
  const dir = await fs.mkdtemp(join(tmpdir(), "bend-film-"));
  try {
    const raw = join(dir, "stream.webm");
    await fs.writeFile(raw, Buffer.from(bytes));
    // Browser recordings omit duration and seek indexes; remux before publishing.
    execFileSync(process.env.FFMPEG || "ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-i",
      raw,
      "-c",
      "copy",
      "-fflags",
      "-autobsf",
      fileURLToPath(new URL("../public/ridgeline.webm", import.meta.url)),
    ]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
} finally {
  await browser.close();
}
