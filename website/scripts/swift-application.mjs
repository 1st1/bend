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
const onlyIfFlag=(n,key)=>!n.else_stmt && n.conditions.length===1 && n.conditions[0].name===key;
const indent=s=>s.split('\n').map(x=>'  '+x).join('\n');
const args=n=>(n.args?.args??[]).map(a=>a.expr);
const bindings={Favorites:['favorites','session','selectedTab','preferencesStore','isPrivate'],BrowserSession:['workspaces','selectedTab'],BrowserTab:['layout','pages','focusedPane','commandClickPaneID'],BrowserWindows:['windows','lastActive'],BrowserWindowSession:['store'],AppDelegate:['store','browserWindows','browserWindowsReady'],BrowserStore:['paneMoveRevision','sidebarTabs','isPrivate','recentTabs','session','selectedTab','pendingAddressEntry','zoomedPanes','closedItems','sleepingPanes','browsers','zoomedPane','linkOpeners','closeLinkTabOnBack','closeLinkPaneOnBack']};
export const entries={Favorites:{selectedSidebarFavorite:'Favorite | null',sidebarTabs:'NativeTab[]',sidebarFavorite:'Favorite | null',favoritePage:'PageHandle | null',favorite:'Favorite | null',canFavorite:'boolean',addFavorite:'string|null',removeFavorite:'void',favoriteTarget:'FavoriteTarget | null',associateFavorite:'void',openFavorite:'void',moveFavorite:'boolean',openLocation:'boolean'},BrowseApp:{main:'void'},BrowserSession:{cycleStep:'TabCycle|null',highlightCycle:'TabCycle|null',reconcileCycle:'TabCycle|null',finishCycle:'string|null',selectExistingTab:'boolean',selectionHistory:'string[]',isValid:'boolean',transfersLastTab:'boolean',releaseWindowPayload:'boolean',acceptsWindowPayload:'boolean',installInBlankWindow:'boolean',transferPane:'boolean',detachPane:'string | null',joinTabs:'boolean',removeTransferredPane:'void'},BrowserStore:{isPanePinned:'boolean',setPanePinned:'void',setTabPinned:'void',toggleTabPinned:'void'},BrowserTab:{windowPayload:'NativeTab|null',hasValidLayout:'boolean',isPinned:'boolean',split:'void',closePane:'void',removePaneForTransfer:'void'},BrowserWindows:{newWindow:'WindowContext',active:'WindowContext | undefined'},BrowserWindowSession:{windowShouldClose:'boolean'},AppDelegate:Object.fromEntries(['newWindow','newTab','openLocation','splitRight','splitBelow','closeTab','zoomPane'].map(key=>[key,'void']))};
const nav={linkPaneToCloseOnBack:'PageHandle | null',linkTabToCloseOnBack:'NativeTab | null',canCloseOnBack:'boolean',canGoBack:'boolean',goBack:'void',closeOnBack:'void'};
const lifecycle={...nav,previewPaneDrag:'void',previewTabDrag:'void',finishWindowRelease:'void',movePane:'boolean',movePaneToTab:'boolean',detachPane:'boolean',separatePanes:'void',refreshTransferredTitles:'void',closeTargets:'string[]',closeTabs:'void',showChangelog:'void',showHistory:'void',showChatHistory:'void',showPageOrNewTab:'void',recentTabOrder:'string[]',pinnedReturnAddress:'string | null',returnToPinnedURL:'void',openPane:'void',duplicateTab:'void',focus:'void',toggleZoom:'void',split:'void',finishInitialAddressEntry:'void',cancelInitialAddressEntry:'boolean',newTab:'void',closeTab:'void',closePage:'void',rememberClosed:'void',reopenClosed:'void',reorderTab:'boolean'};
Object.assign(entries.BrowserStore,lifecycle);
entries.AppDelegate.restoreBrowserWindows='void';
const types={cycle:'TabCycle|null',step:'number',order:'string[]',index:'number',commit:'boolean',previous:'string[]',incoming:'NativeTab',original:'NativeTab',ids:'string[]',next:'NativeSession',group:'keyof typeof closeGroups',fromMainFrame:'boolean',tab:'NativeTab',item:'ClosedItem',workspace:'string | null',inBackground:'boolean',afterCurrent:'boolean',closeIfDownload:'false',pinned:'boolean',axis:'Axis',show:'boolean',sender:'unknown',edge:'Edge',after:'boolean',anchor:'string | null',target:'string'};
export function compileApplication(file=source, appSource=root+'Sources/Browse/BrowseApp.swift', targets=entries, storeSource=root+'Sources/Browse/BrowserStore.swift'){
 const modules={Favorites:root+'Sources/Browse/BrowserFavorites.swift',BrowserSession:file,BrowserTab:file,BrowserStore:storeSource,BrowserWindows:root+'Sources/Browse/BrowserWindows.swift',BrowserWindowSession:root+'Sources/Browse/BrowserWindows.swift',AppDelegate:appSource,BrowseApp:appSource};
 const parsed=new Map();
 function membersOf(type){const f=modules[type];if(!parsed.has(f))parsed.set(f,JSON.parse(execFileSync('swiftc',['-frontend','-dump-parse','-dump-ast-format','json',f],{maxBuffer:32<<20})));return only(parsed.get(f).items.filter(n=>type==='Favorites'?n._kind==='extension_decl':name(n)===type)).members;}
 const output=['// Generated from unchanged native application, session and favorite declarations. Run npm run application:generate.',
 'import { firstIndex, removeWhere, zip, equalSets, insertNew, compactMapEnumerated } from "../../macos/swiftCollections";',
 'import type { WindowContext, DesktopHost, MenuTarget, LaunchHost, RestoreTarget } from \"../windowHost\";',
 'import type { NativeSession, NativeTab, SessionHost, StoreHost, LifecycleHost, ClosedItem, PageHandle, Favorite, NavigationRead, FavoriteRead, FavoriteHost, FavoriteTarget } from "../sessionBindings";',
 'import { optionalMap } from \"../../macos/swiftCollections\";',
 'export type TabCycle={order:string[];index:number};', 'import type {closeGroups} from "./sidebar-policy";', 'import type { Axis, Tree } from "../workspace";', 'import type { Edge } from "./pane-ops";'];
 for(const [type,methods] of Object.entries(targets))for(const [method,result] of Object.entries(methods)){
  const members=membersOf(type);
  const fn=only(members.filter(n=>name(n)===method));
  const params=fn.params?.params??[], locals=new Set(params.map(name)), aliases=new Map();
  const lookup=k=>{assert(/^[\w$]+$/.test(k),`Unknown identifier ${k}`);return !locals.has(k)&&(bindings[type]??[]).includes(k)?'self.'+k:aliases.get(k)??k};
  function expr(n){
   switch(n._kind){
    case 'inout_expr':return expr(n.sub_expr);
    case 'emitted':return n.value;
    case 'string_literal_expr':return JSON.stringify(n.value);
    case 'nil_literal_expr':return 'null';
    case 'boolean_literal_expr':case 'integer_literal_expr':case 'float_literal_expr':return String(n.value);
    case 'array_expr':return `[${(n.elements??[]).map(expr)}]`;
    case 'unresolved_decl_ref_expr':return lookup(n.name);
    case 'unresolved_member_expr':return JSON.stringify(n.name);
    case 'declref_expr':{const m=n.decl.match(/\.(\$\d+)@/);assert(m);return m[1];}
    case 'keypath_expr':assert.equal(n.parsed_path.base._kind,'key_path_dot_expr');return n.parsed_path.field==='hasValidLayout'?'v => hasValidLayout(h,v)':`v => v.${n.parsed_path.field}`;
    case 'closure_expr':return `(${(n.params.params??[]).map(name)}) => ${n.single_expression?expr(only(n.body.elements)):'{\n'+indent(block(n.body.elements))+'\n}'}`;
    case 'paren_expr':return `(${expr(n.sub_expr)})`;
    case 'prefix_unary_expr':assert.equal(n.fn.name,'!');return `!(${expr(only(args(n)))})`;
    case 'tuple_expr':if(type==='Favorites'&&method==='favoriteTarget'){assert.equal(n.elements.length,2);return `{tab:${expr(n.elements[0])},page:${expr(n.elements[1])}}`;}return `[${n.elements.map(expr)}] as const`;
    case 'discard_assignment_expr':return 'void';
    case 'sequence_expr':if(type==='Favorites' && n.elements[0].name==='googleAccountEmail' && n.elements[1].name==='==' && n.elements[2]._kind==='nil_literal_expr' && n.elements[3]?._kind==='ternary_expr')return expr(n.elements[3].then_expr);
      if(method==='hasValidLayout'){const i=n.elements.findIndex(x=>x.fn?.name==='Set');if(i>=0){assert.equal(n.elements[i+1].name,'==');return expr({...n,elements:[...n.elements.slice(0,i),{_kind:'emitted',value:`equalSets(${expr(n.elements[i])}, ${expr(n.elements[i+2])})`},...n.elements.slice(i+3)]})}}
      if(n.elements[1]?._kind==='assign_expr' && n.elements.length>3)return `${expr(n.elements[0])} = ${expr({...n,elements:n.elements.slice(2)})}`;
      if(method==='recentTabOrder' && n.elements[0]._kind==='array_expr' && n.elements[1].name==='+'){assert(n.elements.filter((_,i)=>i%2).every(x=>x.name==='+'));return `${expr(n.elements[0])}.concat(${n.elements.filter((_,i)=>i>0 && i%2===0).map(expr).join(', ')})`;}
      if(type==='Favorites' && n.elements[0].name==='favorites' && n.elements[1].name==='+')return `${expr(n.elements[0])}.concat(${expr(n.elements[2])})`;
      if(n.elements[0]._kind==='discard_assignment_expr')return 'void '+expr(n.elements[2]);return n.elements.map((x,i)=>{
      if(n.elements[i+1]?._kind==='nil_literal_expr' && (x.name==='=='||x.name==='!='))return x.name;
      if(x._kind==='assign_expr')return '=';
      if(x._kind==='ternary_expr')return `? ${expr(x.then_expr)} :`;
      return ({'%':'%','>=':'>=','==':'===','!=':'!==','>':'>','+':'+','-':'-','<':'<','+=':'+=','-=':'-=','||':'||','&&':'&&','??':'??'})[x.name]??expr(x);
    }).join(' ');
    case 'subscript_expr':return `${expr(n.base)}[${expr(only(args(n)))}]`;
    case 'unresolved_dot_expr':{
      if(method==='recentTabOrder' && n.field==='inserted' && n.base.fn?.field==='insert')return `insertNew(${expr(n.base.fn.base)}, ${expr(only(args(n.base)))})`;
      if(type==='BrowserStore' && n.field==='isPinned' && ['tab','replacement'].includes(n.base.name))return `isPinned(${expr(n.base)})`;
      if(type==='BrowseApp' && n.base.name==='NSApplication' && n.field==='shared')return 'self.application';
      if(n.base._kind==='bind_optional_expr')return `${expr(n.base.sub_expr)}?.${n.field}`;
      const v=expr(n.base);if(type==='Favorites'&&v==='SidebarFavorite'&&n.field==='limit')return 'self.limit';if(type==='Favorites'&&n.field==='absoluteString')return v+'.href';if(n.base.name==='self' && n.field==='zoomedPane')return 'self.zoomedPane';if(n.field==='first')return `${v}[0]`;if(n.field==='indices')return `${v}.keys()`;if(n.field==='uuidString')return v;if(n.field==='last')return v+'.at(-1)';if(n.field==='isPinned' && method==='installInBlankWindow')return `isPinned(${v})`;if(n.field==='count'&&n.base.fn?.name==='Set')return `${v}.size`;if(n.field==='count'&&method==='hasValidLayout'&&v==='pageIDs')return `${v}.size`;if(n.field==='count')return v+'.length';if(n.field==='isEmpty')return `(${v}.length === 0)`;
      if(n.field==='hasValidLayout')return `hasValidLayout(self.host, ${v})`;
      if(n.field==='paneIDs')return `h.paneIDs(${v})`;
      if(n.field==='axis'||n.field==='isBefore')return `h.${n.field}(${v})`;
      return `${v}.${n.field}`;
    }
    case 'call_expr':{
      if(type==='Favorites' && n.fn.field==='locationURL'){
        assert.deepEqual(args(n).map(arg=>arg.name),['input','searchEngine','customSearchEngine']);return 'self.resolve(input)';
      }
      const f=n.fn;
      if(f.field==='compactMap' && f.base.fn?.field==='enumerated')return `compactMapEnumerated(${expr(f.base.fn.base)}, ${expr(only(args(n)))})`;
      const a=args(n).map(expr),v=f.base&&expr(f.base),k=f.field??f.name;
      if(f._kind==='unresolved_specialize_expr' && f.sub_expr.name==='Set'){assert(!a.length && ['UUID','String'].includes(only(f.unresolved_params).id));return 'new Set<string>()';}
      if(k==='allSatisfy')return `${v}.every(${only(a)})`;
      if(k==='Set')return `new Set(${only(a)})`;
      if(k==='TabCycle')return `{order:${a[0]},index:${a[1]}}`;
      if(['reconcileCycle','selectionHistory'].includes(method) && k==='filter')return `${v}.filter(${only(a)})`;
      if(k==='contains'&&(v==='movedIDs'||v==='available'))return `${v}.has(${only(a)})`;
      if(['isValid','selectionHistory','reconcileCycle','acceptsWindowPayload'].includes(method)&&k==='map')return `${v}.map(${only(a)})`;
      if(k==='min')return `Math.min(${a.join(', ')})`;
      if(method==='hasValidLayout'){if(k==='Set')return `new Set(${only(a)})`;if(k==='map')return `${v}.map(${only(a)})`;if(k==='contains')return `${v}.has(${only(a)})`;}
      if(type==='Favorites'){
        if(k==='websiteURL')return `self.websiteURL(${only(a)})`;
        if(k==='SidebarFavorite')return `self.createFavorite(${a.join(', ')})`;
        if(k==='existingController'||k==='refreshFavoriteIcon')return `self.${k}(${only(a)})`;
        if(k==='filter')return `${v}.filter(${only(a)})`;
        if(Object.hasOwn(entries.Favorites,k))return `${k==='favorite'?'favoriteForTab':k}(self, ${a.join(', ')})`;
        if(k==='URL')return `URL.parse(${only(a)})`;
        if(k==='sameOrigin')return `self.sameOrigin(${a.join(', ')})`;
        if(k==='newTab'){assert(n.args.args[0].label==='address');return `self.newTab(${a.join(', ')})`;}
        if(k==='editTab')return `self.editTab(${a.length===1?'self.selectedTab.id, ':''}${a.join(', ')})`;
        if(['select','focus','controller','finishInitialAddressEntry'].includes(k))return `self.${k}(${a.join(', ')})`;
        if(k==='navigate'||k==='saveSoon')return `${v}.${k}(${a.join(', ')})`;
      }
      if(type==='BrowserStore' && Object.hasOwn(lifecycle,method)){
        if(f.base?.name==='next' && ['detachPane','transferPane'].includes(k))return `${k}(self.host, ${v}, ${a.join(', ')})`;
        if(k==='moving')return `self.host.moving(${v}, ${a.join(', ')})`;
        if(k==='reversed')return `${v}.slice().reverse()`;
        if(k==='contains' && args(n)[0]._kind!=='closure_expr')return `${v}.includes(${only(a)})`;
        if(k==='filter')return `${v}.filter(${only(a)})`;
        if(k==='zip')return `zip(${a.join(', ')})`;
        if(k==='Dictionary')return `Object.fromEntries(${only(a)})`;
        if(k==='remappingPanes')return `self.host.remapping(${v}, new Map(Object.entries(${only(a)})))`;
        if(k==='split' && v)return `split(self.host, ${v}, ${a.join(', ')})`;
        if(k==='editTab' && a.length===1)return `self.editTab(self.selectedTab.id, ${only(a)})`;
        if(['canonicalAddress','nativePageTitle'].includes(k)&&v==='AddressResolver')return `self.${k}(${only(a)})`;
        if(k==='flatMap'&&['originTabID','commandClickPaneID'].includes(f.base.field)||k==='map'&&f.base.fn?.field==='firstIndex')return `optionalMap(${v}, ${only(a)})`;
        if(k==='map')return `${v}.map(${only(a)})`;
        if(k==='min')return `Math.min(${a.join(', ')})`;
        if(k==='send'&&f.base.name==='blockedPinClose')return `self.blocked(${only(a)})`;
        if(['tab','pane'].includes(k) && f._kind==='unresolved_member_expr')return `{type:${JSON.stringify(k)},previous:${only(a)}}`;
        if(k==='PendingAddressEntry'||k==='init' && f._kind==='unresolved_member_expr')return `{${n.args.args.map((arg,i)=>`${arg.label}:${a[i]}`).join(', ')}}`;
        if(k==='popLast')return `${v}.pop()`;
        if(k==='removeFirst')return `${v}.splice(0, ${only(a)})`;
        if(k==='closePane' && !v)return `closePage(self, ${only(a)})`;
        if(k==='focus')return `focus(self, ${only(a)})`;
        if(k==='navigate' && v)return `${v}.navigate(${only(a)})`;
        if(k==='newTab' && !v && n.args.args[0]?.label==='address')return `newTab(self, undefined, ${only(a)})`;
        if(k==='goBack' && v)return `${v}.goBack()`;
        if(k==='closePane' && v)return `closePane(self.host, ${v}, ${only(a)})`;
        if(k==='Page'||k==='BrowserTab')return `self.host.${k==='Page'?'page':'tab'}(${a.join(', ')})`;
        if(k==='restoring'||k==='splitting')return `self.host.${k}(${[v,...a].join(', ')})`;
        if(['select','requestAddress','saveSoon','closedPaneStates','removeController','snapshot','controller'].includes(k))return `self.${k}(${a.join(', ')})`;
      }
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
      if(k==='remove')return `${v}.splice(${only(a)}, 1)[0]`;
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
  function block(nodes){
   const outerLocals=new Set(locals),outerAliases=new Map(aliases);
   const lines=nodes.flatMap(n=>{
   if(n._kind==='var_decl')return [];
   if(n.fn?.base?.name==='InputDiagnostics' && n.fn.field==='transition')return []; // No native signpost sink.
   if(n._kind==='switch_stmt'){
     const subject=expr(n.subject_expr);if(subject==='group')return `switch (group) {\n`+n.cases.map(c=>`case ${expr(only(c.case_label_items).pattern.sub_expr)}: ${block(c.body.elements)}`).join('\n')+'\n}';
     assert.equal(subject,'pending.kind');
     return `switch (${subject}.type) {\n`+n.cases.map(c=>{
       const pattern=only(c.case_label_items).pattern.sub_expr,kind=pattern.name??pattern.fn?.name;
       assert(['tab','pane'].includes(kind));const [arg]=args(pattern);
       const bind=arg?`const ${name(arg.sub_pattern.sub_pattern)} = ${subject}.previous;\n`:'';
       return `case ${JSON.stringify(kind)}: {\n${indent(bind+block(c.body.elements)+'\nbreak;')}\n}`;
     }).join('\n')+'\n}';
   }
   if(n._kind==='continue_stmt')return 'continue;';
   if(type==='BrowserStore' && method==='newTab' && n._kind==='if_stmt' && onlyIfFlag(n,'closeIfDownload'))return []; // false-only ABI: no WKDownload in this host.

   // A web application has no process arguments. Specialize only a provably
   // unreachable exact argv comparison; an unknown startup branch must compile.
   if(type==='BrowseApp' && n._kind==='if_stmt' && n.conditions.length===1){
     const c=n.conditions[0],drop=c.fn?.base;
     if(c.fn?.field==='elementsEqual' && drop?.fn?.field==='dropFirst' && !args(drop).length && drop.fn.base?.base?.name==='CommandLine' && drop.fn.base.field==='arguments'){
       const array=only(args(c));assert.equal(array._kind,'array_expr');assert(array.elements?.every(x=>x._kind==='string_literal_expr'));
       return array.elements.length ? n.else_stmt?block(n.else_stmt.elements):[] : block(n.then_stmt.elements);
     }
   }
   if(n._kind==='for_each_stmt'){const pat=n.pattern._kind==='pattern_named'?name(n.pattern):n.pattern._kind==='pattern_tuple'?'['+n.pattern.elements.map(x=>name(x.pattern??x)).join(', ')+']':null;assert(pat);return `for (const ${pat} of ${expr(n.parsed_sequence)}) {\n${indent((n.where?`if (!(${expr(n.where)})) continue;\n`:'')+block(n.body.elements))}\n}`;}
   if(n._kind==='return_stmt')return n.result&&n.result._kind!=='<null expr>'?`return ${expr(n.result)}${result.includes('null')&&n.result.fn?.field==='first'?' ?? null':''};`:'return;';
   if(n._kind==='pattern_binding_decl')return n.pattern_entries.map(p=>{
     const id=name(p.pattern.sub_pattern??p.pattern);assert(id);
     const init=p.original_init && expr(p.original_init), target=locals.has(id)?id+'$local':id;locals.add(id);aliases.set(id,target);
     const mutable=!nodes.find(x=>x._kind==='var_decl'&&name(x)===id)?.let;
     const copied=mutable && init==='self.session'?'self.copySession()':mutable && (id==='ordered'||id==='tabs')?`${init}.slice()`:init;
     return init?`${mutable?'let':'const'} ${target} = ${copied};`:`let ${id}: ${id==='firstDestination'?'string | null = null':type==='Favorites'?'Favorite':'Tree'};`;
   });
   if(n._kind==='guard_stmt'||n._kind==='if_stmt'){
     const guard=n._kind==='guard_stmt',out=[],tests=[];
     for(const c of n.conditions){let test;
       if(c._kind==='pattern'){
         const id=name(c.pattern.sub_pattern),value=expr(c.initializer);assert(id);
         if(id!==value){out.push(`const ${id} = ${!guard && tests.length?`(${tests.join(' && ')}) ? ${value} : null`:value};`);locals.add(id);}
         test=`${id} != null`;
       }else test=expr(c);
       if(guard)out.push(`if (!(${test})) { ${block(n.body.elements)} }`);else tests.push(test);
     }
     if(!guard)out.push(`if (${tests.join(' && ')}) {\n${indent(block(n.then_stmt.elements))}\n}`+(n.else_stmt?` else {\n${indent(block(n.else_stmt._kind==='if_stmt'?[n.else_stmt]:n.else_stmt.elements))}\n}`:''));
     return !guard && n.conditions.some(c=>c._kind==='pattern')?[`{\n${indent(out.join('\n'))}\n}`]:out;
   }
   return expr(n)+';';
  }).join('\n');
   locals.clear();outerLocals.forEach(k=>locals.add(k));aliases.clear();outerAliases.forEach((v,k)=>aliases.set(k,v));
   return lines;
  }
  const sig=params.map(p=>{const id=name(p);return `${id}: ${id==='googleAccountEmail'?'null':p.expression?._kind==='nil_literal_expr'?'string | null':id==='anchor'&&['closeTabs','closeTargets'].includes(method)?'string':types[id]??'string'}${p.expression?' = '+expr(p.expression):''}`});
  const host={Favorites:['selectedSidebarFavorite','favoriteTarget','sidebarTabs','sidebarFavorite','favoritePage','favorite','canFavorite'].includes(method)?'self: FavoriteRead':'self: FavoriteHost',BrowseApp:'self: LaunchHost',BrowserSession:['selectionHistory','selectExistingTab','cycleStep','highlightCycle','reconcileCycle','finishCycle'].includes(method)?'self: NativeSession':method==='isValid'?'h: Pick<SessionHost,"paneIDs">, self: NativeSession':'h: SessionHost, self: NativeSession',BrowserTab:method==='hasValidLayout'?'h: Pick<SessionHost,"paneIDs">, self: NativeTab':method==='isPinned'?'self: Pick<NativeTab,"pages">':'h: SessionHost, self: NativeTab',BrowserStore:method==='finishWindowRelease'?'self: Pick<LifecycleHost,"zoomedPanes"|"pendingAddressEntry">':method==='closeTargets'?'self: Pick<LifecycleHost,"sidebarTabs">':method==='recentTabOrder'?'self: Pick<StoreHost,"session"|"existingController"> & {recentTabs:string[]}':method==='pinnedReturnAddress'?'self: Pick<StoreHost,"session"|"existingController">':Object.hasOwn(nav,method)&&!['goBack','closeOnBack'].includes(method)?'self: NavigationRead':Object.hasOwn(lifecycle,method)?'self: LifecycleHost':'self: StoreHost',BrowserWindows:'self: DesktopHost',BrowserWindowSession:'self: {store:{session:{workspaces:{tabs:{isPinned:boolean}[]}[]}}}',AppDelegate:method==='restoreBrowserWindows'?'self: RestoreTarget':'self: MenuTarget'}[type];
  const stmts=fn.body?.elements??only(fn.accessors).body.elements;
  const code=method==='favoritePage'?`return ${expr(only(stmts))} ?? null;`:block(stmts),implicit=['active','windowShouldClose','isPanePinned','isPinned','canCloseOnBack','sidebarTabs'].includes(method);
  output.push('',`export function ${type==='BrowserStore'&&method==='detachPane'?'storeDetachPane':type==='BrowserStore'&&method==='split'?'storeSplit':type==='AppDelegate' && method!=='restoreBrowserWindows'?'menu_'+method:type==='Favorites'&&method==='favorite'?'favoriteForTab':method}(${[host,...sig].join(', ')}): ${result} {\n${indent((implicit?'return ':'')+code)}\n}`);

 }
 return output.join('\n')+'\n';
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const text=compileApplication();if(process.argv.includes('--check'))assert.equal(fs.readFileSync(dest,'utf8'),text,'Stale Swift application code');else fs.writeFileSync(dest,text);
}
