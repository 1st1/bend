import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
const root = fileURLToPath(new URL("../", import.meta.url)),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bend-lifecycle-"));
let server;
try {
  const trace = path.join(tmp, "trace.json");
  execFileSync(path.join(root, "../scripts/test.sh"), ["--filter", "websiteLifecycleTrace"], {
    stdio: "inherit",
    env: { ...process.env, BEND_LIFECYCLE_TRACE: trace },
  });
  server = await createServer({
    root,
    cacheDir: tmp,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  const { initial, makeTab, leaf, activeTab, leaves, urlOf, tabPinned, reducer } =
    await server.ssrLoadModule("/src/bend/workspace.ts");
  let s = {
    ...initial(),
    tabs: [makeTab("base", leaf("base-page", "bend://start"))],
    active: "base",
    mru: ["base"],
    favorites: ["https://example.test/home"],
  };
  const ids = [];
  function key(id) {
    if (!ids.includes(id)) ids.push(id);
    return ids.indexOf(id);
  }
  function shape(t) {
    return "axis" in t ? `${t.axis}:${t.ratio}(${shape(t.a)},${shape(t.b)})` : `p${key(t.id)}`;
  }
  const steps = JSON.parse(fs.readFileSync(trace));
  for (const { action: type, arg, ...expected } of steps) {
    const e =
      type === "child"
        ? { type: "new", url: arg, originPageID: activeTab(s).focus, afterCurrent: true }
        : { type, url: type === "split" ? "bend://start" : arg, id: ids[arg], axis: arg };
    if (type !== "initial") s = reducer(s, e);
    const tabs = s.tabs.map((t) => ({
      id: key(t.id),
      layout: shape(t.tree),
      focus: key(t.focus),
      urls: leaves(t.tree).map(urlOf),
      pinned: tabPinned(t),
    }));
    assert.deepEqual(
      { tabs, active: key(s.active), reopen: !!s.closedItems?.length },
      expected,
      `${type} ${arg}`,
    );
  }
  console.log(`Matched compiled BrowserStore after ${steps.length} lifecycle and favorite states.`);
} finally {
  await server?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
