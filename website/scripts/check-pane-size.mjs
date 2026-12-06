import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Avoid requiring a particular Node version's native TypeScript loader.
const generated = new URL("../src/bend/generated/pane-size.ts", import.meta.url);
const { outputText } = ts.transpileModule(fs.readFileSync(generated, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { minimumSize } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

function tree(layout) {
  if (layout.pane) return { id: layout.pane._0 };
  const { id, axis, fraction, first, second } = layout.split;
  return { id, axis, ratio: fraction, a: tree(first), b: tree(second) };
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bend-layout-"));
try {
  const samples = path.join(dir, "samples.json");
  execFileSync(fileURLToPath(new URL("../../scripts/test.sh", import.meta.url)),
    ["--filter", "websiteMinimumSizeSamples"], {
      env: { ...process.env, BEND_MINIMUM_SIZE_SAMPLES: samples }, stdio: "inherit",
    });
  const rows = JSON.parse(fs.readFileSync(samples, "utf8"));
  assert.equal(rows.length, 51); // all binary trees and axes from one through four leaves
  for (const {layout, width, height} of rows) {
    assert.deepEqual(minimumSize(tree(layout)), {width, height}, JSON.stringify(layout));
  }
  console.log(`${rows.length} translated minimum sizes match BrowseCore.`);
} finally {
  fs.rmSync(dir, {recursive: true, force: true});
}
