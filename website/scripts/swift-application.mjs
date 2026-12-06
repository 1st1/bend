// Lower complete method bodies. Entry points and platform ABI types are explicit;
// control flow, collection mutations, call ordering, and defaults come from Swift.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const source=root+'Sources/BrowseCore/Session.swift';
const dest=root+'website/src/bend/generated/application.ts';
const name=n=>n.name?.base_name?.name;
const only=a=>{assert.equal(a.length,1);return a[0]};
const indent=s=>s.split('\n').map(x=>'  '+x).join('\n');
const args=n=>(n.args?.args??[]).map(a=>a.expr);
const bindings={BrowserSession:['workspaces','selectedTab'],BrowserTab:['layout','pages','focusedPane','commandClickPaneID'],BrowserWindows:['windows','lastActive'],BrowserWindowSession:['store'],AppDelegate:['store','browserWindows','browserWindowsReady'],BrowserStore:['session']};
export const entries={BrowseApp:{main:'void'},BrowserSession:{transferPane:'boolean',detachPane:'string | null',joinTabs:'boolean',removeTransferredPane:'void'},BrowserStore:{isPanePinned:'boolean',setPanePinned:'void',setTabPinned:'void',toggleTabPinned:'void'},BrowserTab:{isPinned:'boolean',split:'void',closePane:'void',removePaneForTransfer:'void'},BrowserWindows:{newWindow:'WindowContext',active:'WindowContext | undefined'},BrowserWindowSession:{windowShouldClose:'boolean'},AppDelegate:Object.fromEntries(['newWindow','newTab','openLocation','splitRight','splitBelow','closeTab','zoomPane'].map(key=>[key,'void']))};
entries.AppDelegate.restoreBrowserWindows='void';
const types={pinned:'boolean',axis:'Axis',show:'boolean',sender:'unknown',edge:'Edge',after:'boolean',anchor:'string | null',target:'string'};
export function compileApplication(file=source, appSource=root+'Sources/Browse/BrowseApp.swift', targets=entries){
 const modules={BrowserSession:file,BrowserTab:file,BrowserStore:root+'Sources/Browse/BrowserStore.swift',BrowserWindows:root+'Sources/Browse/BrowserWindows.swift',BrowserWindowSession:root+'Sources/Browse/BrowserWindows.swift',AppDelegate:appSource,BrowseApp:appSource};
 const parsed=new Map();
 function membersOf(type){const f=modules[type];if(!parsed.has(f))parsed.set(f,JSON.parse(execFileSync('swiftc',['-frontend','-dump-parse','-dump-ast-format','json',f],{maxBuffer:32<<20})));return only(parsed.get(f).items.filter(n=>name(n)===type)).members;}
 const output=['// Generated from unchanged BrowseCore session, BrowserWindows and AppDelegate declarations. Run npm run application:generate.',
 'import { firstIndex, removeWhere } from "../../macos/swiftCollections";',
 'import type { WindowContext, DesktopHost, MenuTarget, LaunchHost, RestoreTarget } from \"../windowHost\";',
 'import type { NativeSession, NativeTab, SessionHost, StoreHost } from "../sessionHost";',
 'import type { Axis, Tree } from "../workspace";', 'import type { Edge } from "./pane-ops";'];
 for(const [type,methods] of Object.entries(targets))for(const [method,result] of Object.entries(methods)){
  const members=membersOf(type);
  const fn=only(members.filter(n=>name(n)===method));
  const params=fn.params?.params??[], locals=new Set(params.map(name)), aliases=new Map();
  const lookup=k=>{assert(/^[\w$]+$/.test(k),`Unknown identifier ${k}`);return !locals.has(k)&&(bindings[type]??[]).includes(k)?'self.'+k:aliases.get(k)??k};
  function expr(n){
   switch(n._kind){
    case 'string_literal_expr':return JSON.stringify(n.value);
    case 'nil_literal_expr':return 'null';
    case 'boolean_literal_expr':case 'integer_literal_expr':case 'float_literal_expr':return String(n.value);
    case 'array_expr':return `[${(n.elements??[]).map(expr)}]`;
    case 'unresolved_decl_ref_expr':return lookup(n.name);
    case 'unresolved_member_expr':return JSON.stringify(n.name);
    case 'declref_expr':{const m=n.decl.match(/\.(\$\d+)@/);assert(m);return m[1];}
    case 'keypath_expr':assert.equal(n.parsed_path.base._kind,'key_path_dot_expr');return `v => v.${n.parsed_path.field}`;
    case 'closure_expr':return `(${(n.params.params??[]).map(name)}) => ${n.single_expression?expr(only(n.body.elements)):'{\n'+indent(block(n.body.elements))+'\n}'}`;
    case 'paren_expr':return `(${expr(n.sub_expr)})`;
    case 'prefix_unary_expr':assert.equal(n.fn.name,'!');return `!(${expr(only(args(n)))})`;
    case 'tuple_expr':throw Error(`Unsupported tuple in ${type}.${method}`);
    case 'sequence_expr':return n.elements.map(x=>{
      if(x._kind==='assign_expr')return '=';
      if(x._kind==='ternary_expr')return `? ${expr(x.then_expr)} :`;
      return ({'==':'===','!=':'!==','>':'>','+':'+','||':'||','&&':'&&','??':'??'})[x.name]??expr(x);
    }).join(' ');
    case 'subscript_expr':return `${expr(n.base)}[${expr(only(args(n)))}]`;
    case 'unresolved_dot_expr':{
      if(type==='BrowserStore' && n.field==='isPinned' && n.base.name==='tab')return `isPinned(${expr(n.base)})`;
      if(type==='BrowseApp' && n.base.name==='NSApplication' && n.field==='shared')return 'self.application';
      if(n.base._kind==='bind_optional_expr')return `${expr(n.base.sub_expr)}?.${n.field}`;
      const v=expr(n.base);if(n.field==='uuidString')return v;if(n.field==='last')return v+'.at(-1)';if(n.field==='count')return v+'.length';if(n.field==='isEmpty')return `(${v}.length === 0)`;
      if(n.field==='paneIDs')return `h.paneIDs(${v})`;
      if(n.field==='axis'||n.field==='isBefore')return `h.${n.field}(${v})`;
      return `${v}.${n.field}`;
    }
    case 'call_expr':{
      const f=n.fn,a=args(n).map(expr),v=f.base&&expr(f.base),k=f.field??f.name;
      if(type==='BrowseApp'){
        if(k==='AppDelegate')return 'self.delegate()';
        if(k==='applyPreferences'&&v==='InputDiagnostics')return 'self.applyInputPreferences()';
        if(k==='setActivationPolicy'||k==='run')return `${v}.${k}(${a.join(', ')})`;
        if(k==='withExtendedLifetime'){assert.equal(a.length,2);return `(${a[1]})()`;}
      }
      if(type==='AppDelegate' && k==='restore')return `${v}.restore(${only(a)})`;
      if(type==='AppDelegate' && k==='openPendingExternalURLs')return `self.openPendingExternalURLs(${only(a)})`;
      if(type==='BrowserStore' && ['editTab','existingController'].includes(k))return `self.${k}(${a.join(', ')})`;
      if(type==='BrowserStore' && Object.hasOwn(entries.BrowserStore,k))return `${k}(self, ${a.join(', ')})`;
      if(type==='BrowserStore' && f.field==='isPinned')return `isPinned(${v})`;
      if(type==='BrowserWindows' && k==='create'){assert.deepEqual(n.args.args.map(a=>a.label),['id','fresh','show']);return `self.create({id:${a[0]},fresh:${a[1]},show:${a[2]}})`;}
      if(type==='BrowserWindows' && k==='save')return 'self.save()';
      if(v && ['requestAddress','newWindow','newTab','split','closeTab','toggleZoom'].includes(k))return `${v}.${k}(${a.join(', ')})`;
      if(k==='firstIndex')return `firstIndex(${v}, ${only(a)})`;
      if(k==='removeAll')return `removeWhere(${v}, ${only(a)})`;
      if(k==='insert')return `${v}.splice(${a[1]}, 0, ${a[0]})`;
      if(k==='remove')return `${v}.splice(${only(a)}, 1)`;
      if(k==='append')return `${v}.push(${n.args.args[0].label==='contentsOf'?'...':''}${only(a)})`;
      if(['first','flatMap','contains'].includes(k))return `${v}.${({first:'find',flatMap:'flatMap',contains:'some'})[k]}(${only(a)})`;
      if(k==='Page')return `h.page(${only(a)})`;
      if(k==='BrowserTab')return `h.tab(${a.join(', ')})`;
      if(k==='UUID')return type==='BrowserWindows'?'self.uuid()':'h.uuid()';
      if(k==='split'&&f._kind==='unresolved_member_expr'){
        assert.deepEqual(n.args.args.map(x=>x.label),['id','axis','fraction','first','second']);
        return `{id:${a[0]}, axis:${a[1]}, ratio:${a[2]}, a:${a[3]}, b:${a[4]}}`;
      }
      if(['inserting','removing','splitting'].includes(k))return `h.${k}(${[v,...a].join(', ')})`;
      if(k==='removeTransferredPane'||k==='removePaneForTransfer')return `${k}(h, ${v??'self'}, ${a.join(', ')})`;
    }
   } throw Error(`Unsupported ${type}.${method}: ${n._kind} ${n.fn?.field??n.fn?.name??''}`);
  }
  function block(nodes){return nodes.flatMap(n=>{
   if(n._kind==='var_decl')return [];
   // A web application has no process arguments. Specialize only a provably
   // unreachable exact argv comparison; an unknown startup branch must compile.
   if(type==='BrowseApp' && n._kind==='if_stmt' && n.conditions.length===1){
     const c=n.conditions[0],drop=c.fn?.base;
     if(c.fn?.field==='elementsEqual' && drop?.fn?.field==='dropFirst' && !args(drop).length && drop.fn.base?.base?.name==='CommandLine' && drop.fn.base.field==='arguments'){
       const array=only(args(c));assert.equal(array._kind,'array_expr');assert(array.elements?.every(x=>x._kind==='string_literal_expr'));
       return array.elements.length ? n.else_stmt?block(n.else_stmt.elements):[] : block(n.then_stmt.elements);
     }
   }
   if(n._kind==='for_each_stmt'){assert.equal(n.pattern._kind,'pattern_named');return `for (const ${name(n.pattern)} of ${expr(n.parsed_sequence)}) {\n${indent(block(n.body.elements))}\n}`;}
   if(n._kind==='return_stmt')return n.result&&n.result._kind!=='<null expr>'?`return ${expr(n.result)};`:'return;';
   if(n._kind==='pattern_binding_decl')return n.pattern_entries.map(p=>{
     const id=name(p.pattern.sub_pattern??p.pattern);assert(id);
     const init=p.original_init && expr(p.original_init), target=locals.has(id)?id+'$local':id;locals.add(id);aliases.set(id,target);
     return init?`const ${target} = ${init};`:`let ${id}: Tree;`;
   });
   if(n._kind==='guard_stmt'||n._kind==='if_stmt'){
     const guard=n._kind==='guard_stmt',out=[],tests=[];
     for(const c of n.conditions){let test;
       if(c._kind==='pattern'){
         const id=name(c.pattern.sub_pattern),value=expr(c.initializer);assert(id);
         if(id!==value){out.push(`const ${id} = ${value};`);locals.add(id);}
         test=`${id} != null`;
       }else test=expr(c);
       if(guard)out.push(`if (!(${test})) { ${block(n.body.elements)} }`);else tests.push(test);
     }
     if(!guard)out.push(`if (${tests.join(' && ')}) {\n${indent(block(n.then_stmt.elements))}\n}`+(n.else_stmt?` else {\n${indent(block(n.else_stmt._kind==='if_stmt'?[n.else_stmt]:n.else_stmt.elements))}\n}`:''));
     return out;
   }
   return expr(n)+';';
  }).join('\n');}
  const sig=params.map(p=>{const id=name(p);return `${id}: ${p.expression?._kind==='nil_literal_expr'?'string | null':types[id]??'string'}${p.expression?' = '+expr(p.expression):''}`});
  const host={BrowseApp:'self: LaunchHost',BrowserSession:'h: SessionHost, self: NativeSession',BrowserTab:method==='isPinned'?'self: Pick<NativeTab,"pages">':'h: SessionHost, self: NativeTab',BrowserStore:'self: StoreHost',BrowserWindows:'self: DesktopHost',BrowserWindowSession:'self: {store:{session:{workspaces:{tabs:{isPinned:boolean}[]}[]}}}',AppDelegate:method==='restoreBrowserWindows'?'self: RestoreTarget':'self: MenuTarget'}[type];
  const stmts=fn.body?.elements??only(fn.accessors).body.elements;
  const code=block(stmts),implicit=['active','windowShouldClose','isPanePinned','isPinned'].includes(method);
  output.push('',`export function ${type==='AppDelegate' && method!=='restoreBrowserWindows'?'menu_'+method:method}(${[host,...sig].join(', ')}): ${result} {\n${indent((implicit?'return ':'')+code)}\n}`);

 }
 return output.join('\n')+'\n';
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const text=compileApplication();if(process.argv.includes('--check'))assert.equal(fs.readFileSync(dest,'utf8'),text,'Stale Swift application code');else fs.writeFileSync(dest,text);
}
