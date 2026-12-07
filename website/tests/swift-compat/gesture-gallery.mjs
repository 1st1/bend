import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// One scrubber, the same named checkpoint in all four renderers. The detailed
// Playwright report retains RGBA errors and diff images for individual failures.
const site = fileURLToPath(new URL("../../", import.meta.url));
const steps = JSON.parse(
  fs.readFileSync(path.join(site, "tests/swift-compat/timeline.json")),
).filter((s) => s.frame);
export default class GestureGallery {
  projects = new Set();
  dir = path.join(site, "tests/swift-compat/results/frames");
  onTestEnd(test, result) {
    if (path.basename(test.location.file) !== "timeline.spec.mjs") return;
    const project = test.parent.project().name;
    this.projects.add(project);
    fs.mkdirSync(this.dir, { recursive: true });
    for (const { frame } of steps) {
      const image = result.attachments.find(
        (a) => a.name === `${frame}-react` || a.name === frame,
      );
      if (image?.body)
        fs.writeFileSync(
          path.join(this.dir, `${project}-${frame}.png`),
          image.body,
        );
      else if (image?.path)
        fs.copyFileSync(
          image.path,
          path.join(this.dir, `${project}-${frame}.png`),
        );
      const native = path.join(
        site,
        `tests/native/window-timeline-${frame}.png`,
      );
      if (fs.existsSync(native))
        fs.copyFileSync(native, path.join(this.dir, `swift-${frame}.png`));
    }
  }
  onEnd() {
    if (!this.projects.size) return;
    fs.writeFileSync(
      path.join(this.dir, "index.html"),
      `<!doctype html><meta charset=utf-8>
<title>Bend · gesture comparison</title><style>
body{background:#18191a;color:#eee;font:15px system-ui;margin:20px}label{display:flex;gap:1em;align-items:center}
input{width:min(55vw,540px)}main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
figure{margin:8px 0}img{display:block;width:100%}figcaption{margin-bottom:4px}</style>
<h1>Bend · gesture comparison</h1><label>Checkpoint <input type=range min=0 max=${steps.length - 1} value=0><output></output></label>
<p>Use the arrow keys to step through the gesture. Click a frame for its original Retina pixels.</p><main></main>
<script>
const steps=${JSON.stringify(steps)}, projects=${JSON.stringify(["swift", ...this.projects])};
const bar=document.querySelector('input'), main=document.querySelector('main');
function render(){const s=steps[bar.value];document.querySelector('output').textContent=s.frame+(s.x==null?'':' ('+s.x+', '+s.y+' pt)');main.replaceChildren();
 for(const p of projects){const f=document.createElement('figure'),c=document.createElement('figcaption'),a=document.createElement('a'),i=new Image();
 c.textContent=p;i.alt=p+' — '+s.frame;a.href=i.src=p+'-'+s.frame+'.png';a.append(i);f.append(c,a);main.append(f)}}
bar.oninput=render;render();</script>`,
    );
  }
}
