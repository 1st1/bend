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
const session = ast('Session.swift'), layout = member(session,'PaneLayout').members;
const edges = member(ast('PaneDropEdge.swift'),'PaneDropEdge').members;
const cases = layout.filter(n => n._kind === 'enum_element_decl');
assert.deepEqual(cases.map(name),['pane','split']);
const fields = {id:'id',axis:'axis',fraction:'ratio',first:'a',second:'b',isAutomatic:'isAutomatic'};
const gap = only(geometry.flatMap(n => n.pattern_entries ?? []).filter(p => name(p.pattern.sub_pattern ?? p.pattern) === 'gap'));
function unsupported(n) { throw Error(`Unsupported Swift layout syntax: ${n._kind} (${n.name ?? ''})`); }

function expr(n) {
  switch(n._kind) {
    case 'nil_literal_expr': return 'null';
    case 'array_expr': return `[${(n.elements??[]).map(expr).join(', ')}]`;
    case 'tuple_expr': return `[${n.elements.map(expr).join(', ')}] as const`;
    case 'declref_expr': {
      const m=n.decl.match(/\.([\w$]+)@/); assert(m); return m[1];
    }
    case 'closure_expr': {
      const params=n.params.params.map(name).join(', '), nodes=n.body.elements;
      return `(${params}) => ${n.single_expression ? `(${expr(only(nodes))})` : `{ ${statements(nodes).join(' ')} }`}`;
    }
    case 'prefix_unary_expr': assert.equal(n.fn.name,'!'); return `!(${expr(only(n.args.args).expr)})`;
    case 'keypath_expr': assert.equal(n.parsed_path.base._kind,'key_path_dot_expr'); return `p => p.${n.parsed_path.field}`;
    case 'boolean_literal_expr': case 'integer_literal_expr': case 'float_literal_expr': return n.value;
    case 'paren_expr': return `(${expr(n.sub_expr)})`;
    case 'unresolved_decl_ref_expr':
      if(n.name === 'self') return 'layout';
      if(n.name === 'usesAutomaticSizing') return 'usesAutomaticSizing(layout)';
      if(n.name === '==') return '===';
      if(n.name === 'paneIDs') return 'paneIDs(layout)';
      if (/^(?:[a-zA-Z_]\w*|[<>+*/-]|\|\||&&|\?\?|\+=)$/.test(n.name)) return n.name;
      break;
    case 'unresolved_dot_expr': {
      if(n.base._kind==='bind_optional_expr') {
        assert.equal(n.field,'0'); return `(${expr(n.base.sub_expr)}?.[0] ?? null)`;
      }
      if (/^\d+$/.test(n.field)) return `${expr(n.base)}[${n.field}]`;
      if(n.base.name==='edge' && ['axis','isBefore'].includes(n.field)) return `${n.field}(edge)`;
      if(n.field==='paneIDs' && ['next','source'].includes(n.base.name)) return `paneIDs(${expr(n.base)})`;
      if(n.base.name==='CGRect' && n.field==='null') return 'nullRect';
      if(n.field==='count') return `${expr(n.base)}.length`;
      if(n.field==='isNull') return `(${expr(n.base)}.x === Infinity)`;
      if(n.field==='isEmpty') return n.base.field==='frame' ? `emptyRect(${expr(n.base)})` : `(!${expr(n.base)}.length)`;
      if(n.field==='contains' && n.base.name==='hidden') return 'id => hidden.has(id)';
      if(n.base.name === 'Self' && ['gap','minimumSize'].includes(n.field)) return n.field;
      const base = ['origin','size'].includes(n.base.field) ? n.base.base : n.base;
      return n.field === 'usesAutomaticSizing' ? `usesAutomaticSizing(${expr(base)})` : `${expr(base)}.${n.field}`;
    }
    case 'unresolved_member_expr': return JSON.stringify(n.name);
    case 'sequence_expr': {
      const [a,op,b]=n.elements;
      if(n.elements.length===3 && op.name==='+' && ['ids','regions'].includes(a.fn?.name)) return `${expr(a)}.concat(${expr(b)})`;
      if(op?.name==='+=' && a.field==='paneIDs') return `${expr(a)}.push(...${expr(b)})`;
      return `(${n.elements.map(expr).join(' ')})`;
    }
    case 'assign_expr': return '=';
    case 'ternary_expr':
      assert(n.cond_expr._kind === '<null expr>' && n.else_expr._kind === '<null expr>');
      return `? ${expr(n.then_expr)} :`;
    case 'subscript_expr': return n.base.name==='result' || n.base.field==='paneIDs' ? `${expr(n.base)}[${expr(only(n.args.args).expr)}]` : `${expr(n.base)}.get(${expr(only(n.args.args).expr)})`;
    case 'call_expr': {
      const fn = n.fn, args = n.args.args ?? [], values = args.map(a=>expr(a.expr));
      const receiver=fn.base && expr(fn.base);
      if(fn.field==='contains') return fn.base.fn?.name==='CGRect' ? `containsPoint(${receiver}, ${only(values)})` : `${receiver}.includes(${only(values)})`;
      if(fn.field==='isDisjoint') return `isDisjoint(${receiver}, ${only(values)})`;
      if(['union','intersection'].includes(fn.field)) return `${fn.field}(${receiver}, ${only(values)})`;
      if(fn.field==='min') return `swiftMin(${receiver}, ${only(values)})`;
      if(['filter','map','flatMap','allSatisfy'].includes(fn.field)) return `${receiver}.${fn.field==='allSatisfy'?'every':fn.field}(${only(values)})`;
      if(fn.field==='reduce') return `${receiver}.reduce(${values[1]}, ${values[0]})`;
      if(fn.name==='Set') return `new Set(${only(values)})`;
      if(fn.name==='UUID') return 'splitID';
      if(fn.name==='replacingNode') return `replacingNode(layout, ${values.join(', ')})`;
      if(fn.field==='splitting') return `splitting(${receiver}, ${values.join(', ')}, splitID)`;
      if(['replacingNode','removing'].includes(fn.field)) return `${fn.field}(${receiver}, ${values.join(', ')})`;
      if(fn._kind==='unresolved_member_expr' && fn.name==='pane') return only(values); // JS leaves already carry their page.
      if (fn._kind === 'unresolved_dot_expr' && ['automaticUnits','fixingSizes'].includes(fn.field))
        return `${fn.field}(${[expr(fn.base), ...values].join(', ')})`;
      if (fn.field === 'append') return `${expr(fn.base)}.push(${only(values)})`;
      const f = expr(fn);
      if (f === 'Double' || f === 'CGFloat') return only(values);
      if (['min','max','minimumSize','place','transform','regions','ids','clippedPaneIDs'].includes(f)) return `${['min','max'].includes(f)?'Math.':''}${f}(${values.join(', ')})`;
      if(f==='CGRect' && args[0].label==='x') return `{ ${args.map((a,i)=>`${a.label}: ${values[i]}`).join(', ')} }`;
      if (f === 'CGRect') {
        assert.deepEqual(args.map(a=>a.label),['origin','size']); assert.equal(values[0],'"zero"');
        return `{ x: 0, y: 0, ...${values[1]} }`;
      }
      if (['CGSize','DividerPlacement','PanePlacement','OverflowRegion','"split"'].includes(f)) {
        const labels = args.map(a=>a.label);
        if(f === '"split"') {
          assert(labels.length===5 || labels.length===6);
          assert.deepEqual(labels,cases[1].name.args.slice(0,labels.length));
        }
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
        const pat=p.pattern.sub_pattern ?? p.pattern;
        assert.equal(pat._kind,'pattern_named'); const v=expr(p.original_init);
        // The only mutable locals in place() are independent copies of a CGRect.
        const decl = member(nodes,name(pat)); assert(decl.let || v==='rect' || name(pat)==='result');
        return `const ${name(pat)} = ${!decl.let && v==='rect'?`{ ...${v} }`:v};`;
      });
      case 'guard_stmt': {
        const [test,...rest]=n.conditions, pat=test.pattern?.sub_expr;
        if (!pat) return `if (!(${n.conditions.map(expr).join(' && ')})) ${only(statements(n.body.elements))}`;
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
      case 'func_decl': {
        const ret={UUID:'string',OverflowRegion:'Region'}[n.result.element_type.id]; assert(ret);
        return [`function ${name(n)}(${name(only(n.params.params))}: Tree): ${ret}[] {`,...statements(n.body.elements),'}'];
      }
      case 'if_stmt': {
        const pre=[], binds=[], conditions=n.conditions.map(c=>{
          if(c._kind!=='pattern') return expr(c);
          if(c.pattern.sub_expr) {
            const sub=expr(c.initializer); assert.equal(c.pattern.sub_expr.fn.name,'split');
            binds.push(...bindings(c.pattern.sub_expr,sub)); return `"axis" in ${sub}`;
          }
          const local=name(c.pattern.sub_pattern);
          if(c.initializer && expr(c.initializer)!==local) pre.push(`const ${local} = ${expr(c.initializer)};`);
          return `${local} != null`;
        });
        return [...(pre.length?['{',...pre]:[]),`if (${conditions.join(' && ')}) {`,...binds,...statements(n.then_stmt.elements),
          ...(n.else_stmt?['} else {',...statements(n.else_stmt.elements)]:[]),'}',...(pre.length?['}']:[])];
      }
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
function emit(path, lines) {
  let indent=0;
  const text=lines.map(line=>{if(line.startsWith('}')) indent--; const out='  '.repeat(indent)+line; if(line.endsWith('{')) indent++; return out;}).join('\n')+'\n';
  if(process.argv.includes('--check')) assert.equal(fs.readFileSync(path,'utf8'),text,'Stale layout output; run npm run layout:generate');
  else fs.writeFileSync(path,text);
}
const edgeCases=edges.filter(n=>n._kind==='enum_element_decl').map(name);
const preview=only(member(edges,'preview').body.elements);
assert.equal(preview._kind,'switch_stmt');
assert.equal(preview.subject_expr.name,'self');
const sessionSource=fs.readFileSync(new URL('Session.swift',core));
const inserting=only(layout.filter(n=>name(n)==='inserting' && /source:\s*Self\b/.test(sessionSource.subarray(n.range.start,n.body.range.start).toString())));
const overflow=member(geometry,'overflowRegions');
const ids=member(overflow.body.elements.filter(n=>n._kind==='func_decl'),'ids');
// A row-center join wraps the whole tree; the selected branch lives in BrowserSession.
const sessionBody=key=>member(member(session,'BrowserSession').members,key).body.elements;
const join=sessionBody('joinTabs');
const whole=only(only(join.filter(n=>n._kind==='if_stmt' && n.else_stmt)).else_stmt.elements);
assert.equal(whole.elements[0].name,'layout');
assert.equal(whole.elements[1]._kind,'assign_expr');
assert.equal(whole.elements[2].fn.name,'split');
// Project the native session decisions onto one web workspace. Web tabs store
// the page itself in the tree and don't have a separate pages[] or command-click ID.
function assignment(nodes, field) {
  const seq=only(nodes.filter(n=>n._kind==='sequence_expr' &&
    (n.elements[0].field ?? n.elements[0].name)===field));
  assert.equal(seq.elements.length,3);
  assert.equal(seq.elements[1]._kind,'assign_expr');
  return expr(seq.elements[2]);
}
const removePage=member(member(session,'BrowserTab').members,'removePaneForTransfer').body.elements;
const focusRule=only(removePage.filter(n=>n._kind==='if_stmt' && n.then_stmt.elements[0].elements?.[0].name==='focusedPane'));
assert(!focusRule.else_stmt);
const transfer=sessionBody('transferPane'), detach=sessionBody('detachPane');
const cleanup=only(sessionBody('removeTransferredPane').filter(n=>n._kind==='if_stmt'));
const keep=only(cleanup.conditions).elements;
assert.equal(keep[0].base.field,'pages'); assert.equal(keep[0].field,'count');
assert.equal(only(cleanup.then_stmt.elements).fn.field,'removePaneForTransfer');
assert.equal(cleanup.else_stmt.elements[0].fn.field,'remove');
const anchor=only(detach.filter(n=>n._kind==='if_stmt' && n.else_stmt));
const insert=only(anchor.then_stmt.elements.filter(n=>n._kind==='call_expr'));
assert.equal(insert.fn.field,'insert'); assert.equal(only(anchor.else_stmt.elements).fn.field,'append');
const ops=[
  '// Generated from BrowseCore/{Session,PaneDropEdge,PaneGeometry}.swift by npm run layout:generate.',
  'import type { Axis, Tree, Leaf } from "../workspace";',
  'import { containsPoint, emptyRect, intersection, isDisjoint, nullRect, swiftMin, union, type Rect, type Size } from "../geometry-primitives";',
  `export type Edge = ${edgeCases.map(s=>JSON.stringify(s)).join(' | ')};`,
  ...['axis','isBefore'].flatMap(key=>[
    `function ${key}(layout: Edge): ${key==='axis'?'Axis':'boolean'} {`,
    `return ${expr(only(only(member(edges,key).accessors).body.elements))};`,'}']),
  'export function edgeAt(point: {x:number;y:number}, size: Size): Edge | null {',...body(member(edges,'at')),'}',
  'export function previewRect(edge: Edge, size: Size): Rect {','switch (edge) {',
  ...preview.cases.map(c=>`case ${expr(only(c.case_label_items).pattern.sub_expr)}: return ${expr(only(c.body.elements))};`),'}','}',
  'export function splitting(layout: Tree, target: string, newID: Leaf, axis: Axis, splitID: string): Tree {',...body(member(layout,'splitting')),'}',
  'export function removing(layout: Tree, target: string): Tree | null {',...body(member(layout,'removing')),'}',
  'export function replacingNode(layout: Tree, target: string, transform: (node: Tree)=>Tree): Tree | null {',...body(member(layout,'replacingNode')),'}',
  'function ids(node: Tree): string[] {',...body(ids),'}','const paneIDs = ids;',
  'export function inserting(layout: Tree, source: Tree, target: string, edge: Edge, splitID: string): Tree | null {',...body(inserting),'}',
  'export function joinRoot(destination: {layout:Tree}, source: {layout:Tree}, edge: Edge, splitID: string): Tree {',`return ${expr(whole.elements[2])};`,'}',
  'export function remainingFocus(focusedPane:string, id:string, next:Tree): string {',
  `return ${expr(only(focusRule.conditions))} ? ${assignment(focusRule.then_stmt.elements,'focusedPane')} : focusedPane;`,'}',
  `export const keepSourceTab = (pageCount:number) => pageCount ${keep.slice(1).map(expr).join(' ')};`,
  `export const detachIndex = (index:number, after:boolean) => ${expr(insert.args.args[1].expr)};`,
  `export const detachedSelection = (tab:{id:string}) => ${assignment(detach,'selectedTab')};`,
  'export function transferSelection(source:string,targetTabID:string) {',
  `return {focus:${assignment(transfer,'focusedPane')},active:${assignment(transfer,'selectedTab')}};`,'}',
  'export function joinSelection(source:{focus:string},destinationID:string) {',
  `return {focus:${assignment(join,'focusedPane').replace(/\.focusedPane\b/g,'.focus')},active:${assignment(join,'selectedTab')}};`,'}',
  'type Region = {paneIDs:string[], frame:Rect};',
  'export function overflowPlacement(layout: Tree, panes: {id:string;frame:Rect}[], viewport: Size) {',
  'function clippedPaneIDs(viewport: Size): string[] {',`return ${expr(only(member(geometry,'clippedPaneIDs').body.elements))};`,'}',
  'function overflowRegions(): Region[] {',...statements(overflow.body.elements.filter(n=>n!==ids)),'}',
  'return {clipped:clippedPaneIDs(viewport), regions:overflowRegions()};','}',
];
emit(output,lines);
emit(new URL('pane-ops.ts',output),ops);
