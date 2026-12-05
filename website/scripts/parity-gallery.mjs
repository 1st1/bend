// Open the result in a browser directly or through Vite. Images live only in test output.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
export default class Gallery {
  onEnd() {
    const dir = fileURLToPath(new URL("../test-results/", import.meta.url));
    if (!fs.existsSync(dir)) return;
    const rows = fs
      .readdirSync(dir)
      .filter(
        (d) =>
          /^window-parity-native-window-\w+$/.test(d) &&
          fs.existsSync(path.join(dir, d, "difference-4x.png")),
      );
    if (!rows.length) return;
    rows.sort(
      (a, b) =>
        Number(b.endsWith("-wallpaper")) - Number(a.endsWith("-wallpaper")) ||
        a.localeCompare(b),
    );
    const target = JSON.parse(
      fs.readFileSync(
        new URL("../tests/native/platform.json", import.meta.url),
        "utf8",
      ),
    );
    const original = new URL(
      "../tests/captures/packaged-desktop.png",
      import.meta.url,
    );
    fs.copyFileSync(original, path.join(dir, "packaged-desktop.png"));
    fs.writeFileSync(
      path.join(dir, "comparison.html"),
      `<!doctype html><html lang="en"><meta charset="utf-8"><title>Bend · visual comparison</title><style>body{background:#18191a;color:#eee;font:15px system-ui;margin:24px}article{display:flex;gap:12px}figure{margin:0;flex:1;min-width:0}img{display:block;width:100%;height:auto}figcaption{margin:6px 0 16px;color:#aaa}</style><h1>Bend window comparison</h1><p><a style="color:#88bfff" href="packaged-desktop.png">Historical reference: packaged Bend on macOS 26.6.2 (2×)</a></p><p>Native target: macOS ${target.macOS} (${target.build}), captured on the host Mac at the same window size. Click an image for the original pixels. The difference image amplifies RGB error fourfold.</p>${rows
        .map(
          (d) =>
            `<h2 id="${d.split("-").at(-1)}">${d.split("-").at(-1)}</h2><article>${[
              ["swift", "Native Bend"],
              ["react", "React"],
              ["difference-4x", "Difference ×4"],
            ]
              .map(
                ([file, label]) =>
                  `<figure><a href="${d}/${file}.png"><img src="${d}/${file}.png" alt="${label}"></a><figcaption>${label}</figcaption></figure>`,
              )
              .join("")}</article>`,
        )
        .join("")}</html>`,
    );
  }
}
