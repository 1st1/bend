// One declaration, not a Swift frontend. Let swiftc parse idiomatic Swift;
// translate only the nodes used by PaneGeometry.minimumSize.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const core = new URL("../../Sources/BrowseCore/", import.meta.url);
const output = new URL("../src/bend/generated/pane-size.ts", import.meta.url);
const name = n => n.name?.base_name?.name;
function members(file, type) {
  const ast = JSON.parse(execFileSync("swiftc", ["-frontend", "-dump-parse",
    "-dump-ast-format", "json", file], { cwd: core, maxBuffer: 16 * 1024 * 1024 }));
  return ast.items.find(n => name(n) === type).members;
}
function only(list) { assert.equal(list.length, 1); return list[0]; }
function unsupported(n) { throw Error(`Unsupported Swift in minimumSize: ${n._kind} (${n.name ?? ""})`); }

function expr(n) {
  switch (n._kind) {
    case "integer_literal_expr": case "float_literal_expr": return n.value;
    case "unresolved_decl_ref_expr":
      if (n.name === "==") return "===";
      if (/^(?:[a-zA-Z_]\w*|[+*-])$/.test(n.name)) return n.name;
      break;
    case "unresolved_dot_expr": return `${expr(n.base)}.${n.field}`;
    case "unresolved_member_expr": return JSON.stringify(n.name);
    case "sequence_expr": return `(${n.elements.map(expr).join(" ")})`;
    // In the parse tree the condition and else branch are adjacent sequence elements.
    case "ternary_expr":
      assert(n.cond_expr._kind === "<null expr>" && n.else_expr._kind === "<null expr>");
      return `? ${expr(n.then_expr)} :`;
    case "call_expr": {
      const fn = expr(n.fn), args = n.args.args;
      if (fn === "CGSize") {
        assert.deepEqual(args.map(a => a.label), ["width", "height"]);
        return `{ ${args.map(a => `${a.label}: ${expr(a.expr)}`).join(", ")} }`;
      }
      if (["min", "max", "minimumSize"].includes(fn))
        return `${fn === "minimumSize" ? fn : `Math.${fn}`}(${args.map(a => expr(a.expr)).join(", ")})`;
    }
  }
  return unsupported(n);
}

const geometry = members("PaneGeometry.swift", "PaneGeometry");
const gap = only(geometry.flatMap(n => n.pattern_entries ?? []).filter(p => name(p.pattern.sub_pattern ?? p.pattern) === "gap"));
const fn = only(geometry.filter(n => name(n) === "minimumSize"));
const layout = name(only(fn.params.params));
const sw = only(fn.body.elements);
assert.equal(sw._kind, "switch_stmt");
assert.equal(expr(sw.subject_expr), layout);
// The sole type adapter: Swift enum payload → the existing React tree fields.
const cases = members("Session.swift", "PaneLayout").filter(n => n._kind === "enum_element_decl");
assert.deepEqual(cases.map(name), ["pane", "split"]);
const fields = { id:"id", axis:"axis", fraction:"ratio", first:"a", second:"b" };
const lines = [
  "// Generated from BrowseCore/PaneGeometry.swift by npm run layout:generate.",
  'import type { Tree } from "../workspace";', "",
  `export const gap = ${expr(gap.original_init)};`,
  `export function minimumSize(${layout}: Tree): { width: number; height: number } {`,
];
const remaining = new Set(["pane", "split"]);
for (const branch of sw.cases) {
  const label = only(branch.case_label_items);
  assert(!Object.keys(label).some(k => /guard|where/i.test(k)), "Unsupported guarded case");
  const pat = label.pattern.sub_expr;
  const tag = pat._kind === "unresolved_member_expr" ? pat.name : pat.fn?.name;
  assert(remaining.delete(tag), "Unexpected or duplicate layout case");
  const isSplit = `"axis" in ${layout}`;
  lines.push(remaining.size ? `  if (${tag === "pane" ? `!(${isSplit})` : isSplit}) {` : "  } else {");
  if (tag === "split") {
    const labels = cases[1].name.args;
    assert.equal(pat.args.args.length, labels.length);
    pat.args.args.forEach(({expr: binding}, i) => {
      if (binding._kind === "discard_assignment_expr") return;
      const local = name(binding.sub_pattern?.sub_pattern ?? {});
      assert(local && fields[labels[i]], "Unsupported split binding");
      lines.push(`    const ${local} = ${layout}.${fields[labels[i]]};`);
    });
  }
  for (const n of branch.body.elements) {
    if (n._kind === "var_decl" && n.let) continue; // companion of pattern_binding_decl
    if (n._kind === "return_stmt") lines.push(`    return ${expr(n.result)};`);
    else if (n._kind === "pattern_binding_decl") for (const p of n.pattern_entries) {
      assert.equal(p.pattern._kind, "pattern_named");
      lines.push(`    const ${name(p.pattern)} = ${expr(p.original_init)};`);
    } else unsupported(n);
  }
}
assert.equal(remaining.size, 0, "Missing layout case");
const text = [...lines, "  }", "}", ""].join("\n");
if (process.argv.includes("--check")) {
  assert.equal(fs.readFileSync(output, "utf8"), text, "Stale pane-size.ts; run npm run layout:generate");
} else fs.writeFileSync(output, text);
