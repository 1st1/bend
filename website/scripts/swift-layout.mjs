// swiftc parses the unmodified native declarations. Only the named kernels below
// are emitted; this is a small layout adapter, not a general Swift runtime.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';

const core = new URL('../../Sources/BrowseCore/', import.meta.url);
const output = new URL('../src/bend/generated/pane-layout.ts', import.meta.url);
const name = n => n.name?.base_name?.name;
function ast(file) {
  return JSON.parse(execFileSync('swiftc',['-frontend','-dump-parse','-dump-ast-format','json',file],{cwd:core,maxBuffer:16*1024*1024})).items;
}
function only(list) { assert.equal(list.length,1); return list[0]; }
const member = (nodes, key) => only(nodes.filter(n => name(n) === key));
const native = ast('PaneGeometry.swift'), geometry = member(native,'PaneGeometry').members;
const layout = member(ast('Session.swift'),'PaneLayout').members;
const cases = layout.filter(n => n._kind === 'enum_element_decl');
assert.deepEqual(cases.map(name),['pane','split']);
const fields = {id:'id',axis:'axis',fraction:'ratio',first:'a',second:'b',isAutomatic:'isAutomatic'};
const gap = only(geometry.flatMap(n => n.pattern_entries ?? []).filter(p => name(p.pattern.sub_pattern ?? p.pattern) === 'gap'));
function unsupported(n) { throw Error(`Unsupported Swift layout syntax: ${n._kind} (${n.name ?? ''})`); }

function expr(n) {
  switch(n._kind) {
    case 'boolean_literal_expr': case 'integer_literal_expr': case 'float_literal_expr': return n.value;
    case 'paren_expr': return `(${expr(n.sub_expr)})`;
    case 'unresolved_decl_ref_expr':
      if(n.name === 'self') return 'layout';
      if(n.name === 'usesAutomaticSizing') return 'usesAutomaticSizing(layout)';
      if(n.name === '==') return '===';
      if (/^(?:[a-zA-Z_]\w*|[+*/-]|\?\?|\+=)$/.test(n.name)) return n.name;
      break;
    case 'unresolved_dot_expr': {
      if(n.base.name === 'Self' && ['gap','minimumSize'].includes(n.field)) return n.field;
      const base = ['origin','size'].includes(n.base.field) ? n.base.base : n.base;
      return n.field === 'usesAutomaticSizing' ? `usesAutomaticSizing(${expr(base)})` : `${expr(base)}.${n.field}`;
    }
    case 'unresolved_member_expr': return JSON.stringify(n.name);
    case 'sequence_expr': return `(${n.elements.map(expr).join(' ')})`;
    case 'assign_expr': return '=';
    case 'ternary_expr':
      assert(n.cond_expr._kind === '<null expr>' && n.else_expr._kind === '<null expr>');
      return `? ${expr(n.then_expr)} :`;
    case 'subscript_expr': return `${expr(n.base)}.get(${expr(only(n.args.args).expr)})`;
    case 'call_expr': {
      const fn = n.fn, args = n.args.args, values = args.map(a=>expr(a.expr));
      if (fn._kind === 'unresolved_dot_expr' && ['automaticUnits','fixingSizes'].includes(fn.field))
        return `${fn.field}(${[expr(fn.base), ...values].join(', ')})`;
      if (fn.field === 'append') return `${expr(fn.base)}.push(${only(values)})`;
      const f = expr(fn);
      if (f === 'Double' || f === 'CGFloat') return only(values);
      if (['min','max','minimumSize','place'].includes(f)) return `${['min','max'].includes(f)?'Math.':''}${f}(${values.join(', ')})`;
      if (f === 'CGRect') {
        assert.deepEqual(args.map(a=>a.label),['origin','size']); assert.equal(values[0],'"zero"');
        return `{ x: 0, y: 0, ...${values[1]} }`;
      }
      if (['CGSize','DividerPlacement','PanePlacement','"split"'].includes(f)) {
        const labels = args.map(a=>a.label);
        if(f === '"split"') assert.deepEqual(labels,cases[1].name.args);
        return `{ ${args.map((a,i)=>`${f==='"split"'?fields[a.label]:a.label}: ${values[i]}`).join(', ')} }`;
      }
    }
  }
  return unsupported(n);
}

// Bind positional Swift enum payloads by their declared labels, not the local names.
function bindings(pat, subject) {
  if (pat._kind === 'unresolved_member_expr') return [];
  const split = pat.fn.name === 'split', labels = split ? cases[1].name.args : ['id'];
  assert.equal(pat.args.args.length,labels.length);
  return pat.args.args.flatMap(({expr:b}, i)=>{
    if(b._kind==='discard_assignment_expr') return [];
    const local=name(b.sub_pattern?.sub_pattern ?? {}), field=fields[labels[i]];
    assert(local && field,'Unsupported layout binding');
    return `const ${local} = ${subject}.${field};`;
  });
}
function statements(nodes) {
  return nodes.flatMap(n=>{
    switch(n._kind) {
      case 'return_stmt': return `return ${expr(n.result)};`;
      case 'var_decl': return []; // companion of a pattern_binding_decl
      case 'pattern_binding_decl': return n.pattern_entries.map(p=>{
        assert.equal(p.pattern._kind,'pattern_named'); const v=expr(p.original_init);
        // The only mutable locals in place() are independent copies of a CGRect.
        const decl = member(nodes,name(p.pattern)); assert(decl.let || v==='rect');
        return `const ${name(p.pattern)} = ${decl.let?v:`{ ...${v} }`};`;
      });
      case 'guard_stmt': {
        const [test,...rest]=n.conditions, pat=test.pattern?.sub_expr;
        assert.equal(pat?.fn?.name,'split'); const subject=expr(test.initializer);
        const fail=only(statements(n.body.elements)); assert(fail.startsWith('return '));
        return [`if (!("axis" in ${subject})) ${fail}`, ...bindings(pat,subject), ...rest.map(c=>`if (!(${expr(c)})) ${fail}`)];
      }
      case 'switch_stmt': {
        const subject=expr(n.subject_expr), seen=new Set();
        const branches=n.cases.flatMap((branch,i)=>{
          const label=only(branch.case_label_items); assert(!Object.keys(label).some(k=>/guard|where/i.test(k)));
          const pat=label.pattern.sub_expr, tag=pat.fn?.name ?? pat.name; seen.add(tag);
          return [i ? '} else {' : `if (${tag==='pane'?`!("axis" in ${subject})`:`"axis" in ${subject}`}) {`, ...bindings(pat,subject), ...statements(branch.body.elements)];
        });
        assert.equal(n.cases.length,2); assert.deepEqual(seen,new Set(['pane','split'])); return [...branches,'}'];
      }
      case 'if_stmt': return [`if (${expr(only(n.conditions))}) {`,...statements(n.then_stmt.elements),'} else {',...statements(n.else_stmt.elements),'}'];
      case 'call_expr': case 'sequence_expr': return `${expr(n)};`;
      default: return unsupported(n);
    }
  });
}
const body = n => statements(n.body.elements);
const lines = [
  '// Generated from BrowseCore/{PaneGeometry,Session}.swift by npm run layout:generate.',
  'import type { Axis, Tree } from "../workspace";', '',
  'type Size = { width: number; height: number };', 'type Rect = Size & { x: number; y: number };',
  'export type Divider = { id: string; axis: Axis; frame: Rect; firstLength: number; available: number; minimum: number; maximum: number };',
  `export const gap = ${expr(gap.original_init)};`,
  'export function minimumSize(layout: Tree): Size {', ...body(member(geometry,'minimumSize')), '}',
  'function usesAutomaticSizing(layout: Tree): boolean {', ...body(only(member(layout,'usesAutomaticSizing').accessors)), '}',
  'function automaticUnits(layout: Tree, axis: Axis): number {', ...body(member(layout,'automaticUnits')), '}',
  'export function fixingSizes(layout: Tree, target: string, value: number, fractions: ReadonlyMap<string,number>): Tree {', ...body(member(layout,'fixingSizes')), '}',
  'export function fraction({minimum, maximum, available}: Divider, length: number): number {',
  `return ${expr(only(member(member(native,'DividerPlacement').members,'fraction').body.elements))};`, '}',
  'export function paneGeometry(layout: Tree, viewport: Size) {',
  'const panes: { id: string; frame: Rect; insertionAxis: Axis }[] = [], dividers: Divider[] = [];', 'let size: Size;',
  'function place(layout: Tree, rect: Rect, insertionAxis: Axis) {', ...body(member(geometry,'place')), '}',
  ...body(only(geometry.filter(n=>n._kind==='constructor_decl'))), 'return {size, panes, dividers};', '}',
];
let indent=0;
const text=lines.map(line=>{if(line.startsWith('}')) indent--; const out='  '.repeat(indent)+line; if(line.endsWith('{')) indent++; return out;}).join('\n')+'\n';
if(process.argv.includes('--check')) assert.equal(fs.readFileSync(output,'utf8'),text,'Stale pane-layout.ts; run npm run layout:generate');
else fs.writeFileSync(output,text);
