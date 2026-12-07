// The size inventory doubles as the build's import-boundary check. New source
// files cannot silently disappear from the count or introduce a reverse edge.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const allowed = {
  macos: ["macos"],
  showcase: ["showcase"],
  bend: ["bend", "macos"],
  playground: ["playground", "bend", "macos", "showcase"],
};
const totals = new Map();
const errors = [];

function layer(file) {
  const rel = path.relative(src, file);
  if (["main.tsx", "env.d.ts"].includes(rel)) return "playground";
  return rel.split(path.sep)[0];
}

function visit(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      visit(file);
      continue;
    }
    const group = layer(file);
    const ext = path.extname(file);
    const kind = {
      ".ts": "TS/TSX",
      ".tsx": "TS/TSX",
      ".css": "CSS",
      ".json": "Data/HTML",
      ".html": "Data/HTML",
    }[ext];
    if (!Object.hasOwn(allowed, group) || !kind) {
      errors.push(`Unclassified source: ${path.relative(src, file)}`);
      continue;
    }
    const bytes = fs.readFileSync(file);
    const text = bytes.toString("utf8");
    const lines = text
      ? text.split("\n").length - Number(text.endsWith("\n"))
      : 0;
    const row = totals.get(group) ?? {
      Files: 0,
      "TS/TSX": 0,
      CSS: 0,
      "Data/HTML": 0,
      Lines: 0,
      Bytes: 0,
    };
    row.Files++;
    row[kind] += lines;
    row.Lines += lines;
    row.Bytes += bytes.length;
    totals.set(group, row);

    const imports =
      kind === "TS/TSX"
        ? ts
            .preProcessFile(text, true, true)
            .importedFiles.map((ref) => ref.fileName)
        : ext === ".css"
          ? [...text.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)].map(
              (m) => m[1],
            )
          : [];
    for (const specifier of imports) {
      if (!specifier.startsWith(".") && !specifier.startsWith("/")) continue;
      const local = specifier.split("?")[0];
      const dest = local.startsWith("/src/")
        ? path.resolve(src, local.slice(5))
        : path.resolve(dir, local);
      if (!allowed[group].includes(layer(dest))) {
        errors.push(
          `${path.relative(src, file)} → ${specifier}: ${group} may import only ${allowed[group].join(", ")}`,
        );
      }
    }
  }
}
visit(src);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else if (!process.argv.includes("--check")) {
  const rows = Object.fromEntries(
    Object.keys(allowed).map((name) => [name, totals.get(name)]),
  );
  rows.Total = Object.fromEntries(
    Object.keys(rows.macos).map((key) => [
      key,
      [...totals.values()].reduce((n, row) => n + row[key], 0),
    ]),
  );
  console.table(rows);
  console.log(
    "Physical source lines and UTF-8 bytes under src/. Includes generated Swift exports, sample HTML and bootstrap; excludes public assets, tests, tools and dependencies.",
  );
}
