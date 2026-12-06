import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Avoid requiring a particular Node version's native TypeScript loader.
const generated = new URL("../src/bend/generated/pane-layout.ts", import.meta.url);
const { outputText } = ts.transpileModule(fs.readFileSync(generated, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { paneGeometry, fraction, fixingSizes } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

function tree(layout) {
  if (layout.pane) return { id: layout.pane._0 };
  const { id, axis, fraction, first, second } = layout.split;
  return { id, axis, ratio: fraction, a: tree(first), b: tree(second), isAutomatic:layout.split.isAutomatic };
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bend-layout-"));
try {
  const samples = path.join(dir, "samples.json");
  execFileSync(fileURLToPath(new URL("../../scripts/test.sh", import.meta.url)),
    ["--filter", "websiteMinimumSizeSamples"], {
      env: { ...process.env, BEND_MINIMUM_SIZE_SAMPLES: samples }, stdio: "inherit",
    });
  const rows = JSON.parse(fs.readFileSync(samples, "utf8"));
  assert.equal(rows.length, 106);
  const rect = ([[x,y],[width,height]]) => ({x,y,width,height});
  let edits = 0;
  for (const {layout, viewport:[width,height], size, panes, dividers} of rows) {
    const base = tree(layout), g = paneGeometry(base, {width,height});
    assert.deepEqual([g.size.width,g.size.height], size);
    assert.deepEqual(g.panes, panes.map(p => ({...p,frame:rect(p.frame)})));
    const fractions = new Map(g.dividers.map(d => [d.id,d.firstLength/d.available]));
    assert.equal(g.dividers.length, dividers.length);
    for (const [i,{changes,frame,...d}] of dividers.entries()) {
      const actual = g.dividers[i];
      assert.deepEqual(actual, {...d,frame:rect(frame)});
      for (const change of changes) {
        const f = fraction(actual, change.length);
        assert.equal(f, change.fraction);
        const fixed = fixingSizes(base,d.id,f,fractions);
        assert.deepEqual(fixed, tree(change.layout));
        edits++;
      }
    }
  }
  console.log(`${rows.length} layouts and ${edits} divider edits match BrowseCore.`);
} finally {
  fs.rmSync(dir, {recursive: true, force: true});
}
