// Project the live window's horizontal stack and pane tool strip. Slot interiors,
// native-only modifiers and WebKit operations belong to the host adapters.
import {compileRows} from './swift-rows.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../../Sources/Browse/BrowserView.swift',import.meta.url));
const dest=new URL('../src/bend/generated/BrowserChrome.tsx',import.meta.url);
const name=n=>n.name?.base_name?.name;
const only=xs=>{assert.equal(xs.length,1);return xs[0]};
const args=n=>(n.args?.args??[]).map(a=>a.expr);
const tag=n=>n.fn?.name??n.fn?.field;
const content=n=>args(n).at(-1).body.elements;
const base=n=>n.fn?.base ? base(n.fn.base) : n;
function* walk(n){if(!n||typeof n!=='object')return;yield n;for(const x of Object.values(n))yield* walk(x);}
const path=n=>n.base?`${path(n.base)}.${n.field}`:n.name;
const bindings={focused:'p.focused',paneHovered:'p.hovered',pinned:'p.pinned','store.sidebarSide':'s.side','store.sidebarVisible':'s.visible','tab.pages.count':'p.pageCount',
  'controller.isLoading':'p.loading','controller.isStartPage':'p.start','controller.canGoForward':'p.forward',maximized:'p.zoomed'};
function expr(n){
  if(n._kind==='string_literal_expr')return JSON.stringify(n.value);
  if(n._kind==='integer_literal_expr')return n.value;
  if(n._kind==='unresolved_member_expr'&&['left','right'].includes(n.name))return JSON.stringify(n.name);
  if(n._kind==='call_expr'&&tag(n)==='canGoBack')return 'p.back';
  if(n._kind==='prefix_unary_expr'&&tag(n)==='!')return '!'+expr(only(args(n)));
  if(n._kind==='pattern' && tag(n.initializer)==='pinnedReturnAddress')return 'p.returnAddress';
  if(n._kind==='sequence_expr')return n.elements.map(x=>x._kind==='ternary_expr'?`? ${expr(x.then_expr)} :`:({'||':'||','&&':'&&','||':'||','==':'===','>':'>'}[x.name]??expr(x))).join(' ');
  const v=bindings[path(n)];assert(v,`Unsupported expression ${path(n)} (${n._kind})`);return v;
}
const effect={'store.focus':'focus','store.goBack':'back','controller.webView.goForward':'forward',
  'controller.webView.stopLoading':'stop','controller.webView.reload':'reload','store.toggleZoom':'zoom','store.returnToPinnedURL':'returnPinned'};
function action(n){
  if(n._kind==='if_stmt')return `if (${expr(only(n.conditions))}) { ${n.then_stmt.elements.map(action).join(' ')} }`+(n.else_stmt?` else ${action(n.else_stmt)}`:'');
  const method=path(n.fn), op=effect[method];
  assert(op,`Unsupported pane action ${method}`);
  assert.deepEqual(args(n).map(path),method.startsWith('store.')?['pageID']:[]);
  return `p.act("${op}");`;
}
const pinSource=fileURLToPath(new URL('../../Sources/Browse/PinCloseButton.swift',import.meta.url));
function parse(file){
  const ast=JSON.parse(execFileSync('swiftc',['-frontend','-dump-parse','-dump-ast-format','json',file],{maxBuffer:32<<20}));
  return (type,member)=>only(only(ast.items.filter(n=>name(n)===type)).members.filter(n=>name(n)===member)).accessors[0].body.elements;
}
export function compileBrowser(file=source,pinFile=pinSource){
  const body=parse(file),pin=parse(pinFile);
  const rows=compileRows(body('SidebarTabRow','body'),member=>pin('PinCloseButton',member));
  const stack=base(only(body('BrowserView','body')));assert.equal(tag(stack),'HStack');assert.equal(args(stack)[0].value,'0');
  const slots=content(stack).map(n=>{
    if(tag(base(n))==='Group'){assert([...walk(n)].some(x=>tag(x)==='MountedTabContent'));return '{s.canvas}';}
    assert.equal(n._kind,'if_stmt');const condition=expr(only(n.conditions)),slot=only(n.then_stmt.elements).name;
    if(slot==='chatSidebar')return `{${condition} && s.chat}`;
    assert.equal(slot,'dockedSidebar'); // Keep the panel mounted across visibility changes for exit and floating transitions.
    const side=condition.replace('s.visible && ','');assert.notEqual(side,condition);
    return `{${side} && s.sidebar(s.visible)}`;
  });
  const tools=only([...walk(body('BrowserPane','header'))].filter(n=>tag(n)==='fixedSize'&&tag(base(n))==='HStack'&&[...walk(n)].some(x=>tag(x)==='PinCloseButton')));
  function item(n){
    if(n._kind==='if_stmt')return `{(${expr(only(n.conditions))}) && <>${n.then_stmt.elements.map(item).join('')}</>}`;
    if(n._kind==='pattern_binding_decl'){
      const entry=only(n.pattern_entries);
      assert.equal(name(entry.pattern),'maximized');
      const [lookup,op,id]=entry.original_init.elements;
      assert.deepEqual([path(lookup.base),path(only(args(lookup))),op.name,id.name],['store.zoomedPanes','tab.id','==','pageID']);
      return '';
    }
    if(n._kind==='var_decl'){assert.equal(name(n),'maximized');return '';}
    const leaf=base(n);
    if(tag(leaf)==='HStack')return content(leaf).map(item).join('\n');
    if(tag(leaf)==='WebsitePermissionMenu')return '{p.permissions}';
    if(tag(leaf)==='PinCloseButton')return '{p.pinClose}';
    assert.equal(tag(leaf),'iconButton');const [icon,label]=args(leaf),ops=content(leaf).map(action).join(' ');
    let disabled='false';for(let m=n;m!==leaf;m=m.fn.base)if(tag(m)==='disabled')disabled=expr(only(args(m)));
    return `<IconButton name={${expr(label)}} disabled={${disabled}} onClick={() => { ${ops} }}><Symbol name={${expr(icon)}} /></IconButton>`;
  }
  const chrome=`// Generated from BrowserView.body and BrowserPane.header. Run npm run swiftui:generate.\nimport type { ReactNode } from "react";\nimport { IconButton } from "../../macos/Controls";\nimport { PaneSymbol as Symbol, type PaneBindings } from "../paneBindings";\n\nexport function BrowserShell(s: {side: "left" | "right"; visible: boolean; sidebar: (visible:boolean)=>ReactNode; canvas: ReactNode; chat: ReactNode}) {\n  return <>\n    ${slots.join('\n    ')}\n  </>;\n}\n\nexport function PaneTools(p: PaneBindings) {\n  return <div className="pane-tools">\n    ${item(tools).replaceAll('\n','\n    ')}\n  </div>;\n}\n`;
  return {chrome,rows};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {chrome,rows}=compileBrowser();
  for(const [file,out] of [[dest,chrome],[new URL('SidebarRow.tsx',dest),rows]]){
    if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8'),out,`Stale ${file.pathname}`);else fs.writeFileSync(file,out);
  }
}
