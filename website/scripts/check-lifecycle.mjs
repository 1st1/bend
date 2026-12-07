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
  const visitTrace=path.join(tmp,"visits.json");
  const sharedVisits=path.join(tmp,"shared-visits.json");
  const linkBack=path.join(tmp,"link-back.json");
  const siteClear=path.join(tmp,"clear-site.json");
  const legacyStack=path.join(tmp,"legacy-stack.json");
  execFileSync(path.join(root, "../scripts/test.sh"), ["--filter", "websiteLifecycleTrace|websiteVisitsTrace|websiteSharedVisitsTrace|websiteLinkBackTrace|websiteSiteClearTrace|websiteLegacyStackTrace"], {
    stdio: "inherit",
    env: { ...process.env, BEND_LIFECYCLE_TRACE: trace, BEND_VISITS_TRACE: visitTrace, BEND_SHARED_VISITS:sharedVisits,BEND_LINK_BACK_TRACE:linkBack,BEND_SITE_CLEAR_TRACE:siteClear,BEND_LEGACY_STACK_TRACE:legacyStack },
  });
  server = await createServer({
    root,
    cacheDir: tmp,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  const { initial, favoriteRecord, makeTab, leaf, activeTab, leaves, urlOf, tabPinned, recent, reducer } =
    await server.ssrLoadModule("/src/bend/workspace.ts");
  let s = {
    ...initial(),
    workspaces:[{id:"workspace",tabs: [makeTab("base", leaf("base-page", "bend://start"))]}],
    selectedTab: "base",
    mru: ["base"],
    favorites: [favoriteRecord("https://example.test/home")],
  };
  // Use the same window serialization and navigation adapters as the desktop.
  const {restoreWorkspace,serializeWorkspace}=await server.ssrLoadModule('/src/bend/restoreWorkspace.ts');
  const {DesktopHistory,parentHistory}=await server.ssrLoadModule('/src/bend/desktopHistory.ts');
  const {partitionWindow,canNavigateBack}=await server.ssrLoadModule('/src/bend/sessionHost.ts');
  const {navigationFor,focused}=await server.ssrLoadModule('/src/bend/workspace.ts');
  const {backClosesPage}=await server.ssrLoadModule('/src/bend/generated/navigation-policy.ts');
  const link=JSON.parse(fs.readFileSync(linkBack));
  let linked=s,lastVisits=0;
  const nativeID=new Map([['base',link.base],['base-page',link.opener]]);
  for(const {action,address,selected,focus,tabs,rawBack,marker,canBack,visits} of link.steps){
    const event={type:action,url:address,source:'base-page',id:activeTab(linked).focusedPane,
      at:visits[0].date+(lastVisits===visits.length?1:0)};
    linked=reducer(linked,event);lastVisits=visits.length;
    const tab=activeTab(linked),page=focused(tab),nav=navigationFor(linked,page);
    if(action==='linkPane')nativeID.set(page.id,link.child);
    assert.deepEqual(linked.workspaces[0].tabs.map(t=>({id:nativeID.get(t.id),panes:leaves(t.layout).map(p=>nativeID.get(p.id))})),tabs);
    assert.deepEqual([nativeID.get(tab.id),nativeID.get(page.id),page.address],[selected,focus,address]);
    assert.deepEqual([nav.cursor>0,backClosesPage(nav.closeMarker??null,nav.history[nav.cursor-1]??null),canNavigateBack(linked,page)],[rawBack,marker,canBack]);
    assert.deepEqual(linked.history.visits,visits);
    console.log(`Link-pane ${action}: ${tab.pages.length} panes, marker=${marker}, canBack=${canBack}, visits=${visits.length}`);
  }
  const disk=new Map(),storage={getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v)};
  {
    const events=JSON.parse(fs.readFileSync(siteClear));
    const history=h=>({visits:h.visits.map(({url,title,date})=>({url,title,date})),choices:h.choices});
    storage.setItem('bend.desktop.v1.history',JSON.stringify(history(events[0].views[0])));
    let owner=new DesktopHistory(storage),guests=[s,s];
    for(const {event,views} of events){
      if(event==='reload'){
        guests=guests.map(w=>restoreWorkspace(serializeWorkspace(w,true)));owner=new DesktopHistory(storage);
      }else if(event!=='seed')guests[1]=owner.apply(guests[1],{type:'clearSite',url:event});
      assert.deepEqual(guests.map(w=>owner.view(w).history),views.map(history),`Site deletion: ${event}`);
      console.log(`Site deletion ${event}: ${views[0].visits.length} visits, ${views[0].choices.length} choices in both windows`);
    }
    disk.clear();
  }
  let profile=new DesktopHistory(storage),windows=[s];
  for(const {event,url,views} of JSON.parse(fs.readFileSync(sharedVisits))){
    if(event==='detach'){
      const split=profile.apply(windows[0],{type:'split',axis:'horizontal',url:'bend://start'});
      const plan=partitionWindow(split,split.selectedTab,activeTab(split).focusedPane);
      assert.equal(plan.kind,'transfer');windows=[plan.source,plan.detached];
    }else if(event==='reload'){
      windows=windows.map(w=>restoreWorkspace(serializeWorkspace(w,true)));profile=new DesktopHistory(storage);
    }else{
      const i=event==='destination'?1:0;
      windows[i]=parentHistory(profile).apply(windows[i],{type:'navigate',url,at:views[i][0].date});
    }
    assert.deepEqual(windows.map(w=>parentHistory(profile).view(w).history.visits),views,event);
    console.log(`Shared WebKit visits: ${event} → ${views.map(v=>v.length).join('/')}`);
  }
  const legacy=JSON.parse(fs.readFileSync(legacyStack)),url=legacy.addresses.at(-1);
  const stripped=visits=>visits.map(({url,title,date})=>({url,title,date}));
  const history={visits:stripped(legacy.saved),choices:[]};
  assert.deepEqual(history.visits.map(v=>v.url),[url,legacy.addresses[0]]);
  const tree={id:'old-page',cursor:2,history:legacy.addresses,pinned:true,pinnedURL:url};
  const embedded=restoreWorkspace(JSON.stringify({...initial(),navigation:undefined,workspaces:undefined,history,
    tabs:[{id:'old',tree,focus:tree.id,chat:false,messages:[]}],active:'old',mru:['old'],favorites:[url],favoritePanes:{[url]:tree.id}}));
  assert.equal(activeTab(embedded).pages[0].favoriteID,url);assert(tabPinned(activeTab(embedded)));
  const snapshot=(entries,cursor)=>({...embedded,navigation:{[tree.id]:{history:entries,cursor}}});
  for(let restored of [embedded,restoreWorkspace(JSON.stringify(snapshot(legacy.addresses,2)))]){
    restored=restoreWorkspace(serializeWorkspace(restored));
    assert.deepEqual(restored.history.visits,stripped(legacy.disk));
    for(const {event,address,canBack,canForward,back,forward,visits} of legacy.steps){
      if(event!=='mounted')restored=reducer(restored,{type:event,at:visits[0].date+1});
      const page=focused(activeTab(restored)),nav=navigationFor(restored,page);
      assert.deepEqual([page.address,canNavigateBack(restored,page),nav.cursor+1<nav.history.length,
        nav.history[nav.cursor-1]??null,nav.history[nav.cursor+1]??null],[address,canBack,canForward,back,forward]);
      assert.deepEqual(restored.history.visits,history.visits,'migration and rejected traversals do not generate document completions');
      const mounted=stripped(visits);
      assert(mounted[0].date>history.visits[0].date);
      assert.deepEqual(mounted,[{...history.visits[0],date:legacy.steps[0].visits[0].date},...history.visits.slice(1)]);
    }
  }
  // A fix that simply discards the entire stack would also pass at C alone.
  const neighbor=url+'-next',earlier=url+'-prior';
  const middle=restoreWorkspace(JSON.stringify(snapshot([...legacy.addresses.slice(0,-1),earlier,url,neighbor,'bend://guide'],3)));
  assert.deepEqual(middle.navigation[tree.id],{history:[earlier,url,neighbor],cursor:1});
  const internal=snapshot(legacy.addresses,1);
  const atHistory=restoreWorkspace(JSON.stringify({...internal,workspaces:internal.workspaces.map(w=>({...w,
    tabs:w.tabs.map(t=>({...t,pages:t.pages.map(p=>({...p,address:'bend://history'}))}))}))}));
  assert.deepEqual(atHistory.navigation[tree.id],{history:[],cursor:-1});
  console.log('Legacy stack: both snapshot formats match native reload at C, Back/Forward unavailable, 2 visits; only native document completion refreshes C.');
  const ids = [];
  function key(id) {
    if (!ids.includes(id)) ids.push(id);
    return ids.indexOf(id);
  }
  function shape(t) {
    return "axis" in t ? `${t.axis}:${t.ratio}(${shape(t.a)},${shape(t.b)})` : `p${key(t.id)}`;
  }
  const steps = JSON.parse(fs.readFileSync(trace));
  let visiting=s, lastCount=0;
  for(const {action,arg,visits,baseSelected,address,canBack,canForward,backURL,forwardURL} of JSON.parse(fs.readFileSync(visitTrace))){
    const background=visiting.workspaces[0].tabs.find(t=>t.id!=='base');
    const event=action==='background'?{type:'new',url:arg,inBackground:true}:
      action==='selectBackground'||action==='selectBase'?{type:'select',id:action==='selectBase'?'base':background.id}:
      {type:action,url:arg,id:'base-page'};
    // Distinct time on no-op events catches spurious visits even when merged.
    visiting=reducer(visiting,{...event,at:visits[0].date+(visits.length===lastCount?1:0)});
    assert.equal(visiting.selectedTab==='base',baseSelected);
    assert.deepEqual(visiting.history.visits,visits,action);lastCount=visits.length;
    const page=focused(activeTab(visiting)),nav=navigationFor(visiting,page);
    const previous=nav.history[nav.cursor-1]??null,next=nav.history[nav.cursor+1]??null;
    assert.deepEqual([page.address,canNavigateBack(visiting,page),next!==null,previous,next],[address,canBack,canForward,backURL,forwardURL],`${action} ${address}`);
    console.log(`WebKit visit replay: ${action} ${address} ← ${backURL??'none'} / → ${forwardURL??'none'}; ${visits.length} visits`);
  }
  for (const { action: type, arg, ...expected } of steps) {
    const e =
      type === "cycleStep" ? {type,step:arg} : type === "cycleFinish" ? {type,commit:arg} :
      type === "detachAt" ? {type:'detach',id:ids[arg[0]],anchor:ids[arg[1]],after:false} :
      type === "movePaneToTab" ? {type,from:ids[arg[0]],tab:ids[arg[1]]} :
      type === "movePane" ? {type,from:ids[arg[0]],to:ids[arg[1]],edge:'top'} :
      type === "separate" ? {type,ids:arg.map(i=>ids[i])} :
      type === "closeGroup" ? {type,anchor:ids[arg[0]],group:arg[1]} : type === "child"
        ? { type: "new", url: arg, originPageID: activeTab(s).focusedPane, afterCurrent: true }
        : { type, url: type === "split" ? "bend://start" : arg, id: ids[arg], axis: arg };
    if (type !== "initial") s = reducer(s, e);
    const tabs = s.workspaces[0].tabs.map((t) => ({
      id: key(t.id),
      layout: shape(t.layout),
      focus: key(t.focusedPane),
      urls: leaves(t.layout).map(({id})=>urlOf(t.pages.find(p=>p.id===id))),
      pinned: tabPinned(t),zoom:s.zooms?.[t.id]?key(s.zooms[t.id]):-1,
    }));
    assert.deepEqual(
      { tabs, active: key(s.selectedTab), reopen: !!s.closedItems?.length, recent:recent(s).map(t=>key(t.id)), highlight:s.cycle?key(s.cycle.order[s.cycle.index]):-1, frozen:s.cycle?.order.map(key)??[] },
      expected,
      `${type} ${arg}`,
    );
  }
  console.log(`Matched compiled BrowserStore after ${steps.length} lifecycle and favorite states.`);
} finally {
  await server?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
