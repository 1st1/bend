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
  execFileSync(path.join(root, "../scripts/test.sh"), ["--filter", "websiteLifecycleTrace|websiteVisitsTrace|websiteSharedVisitsTrace|websiteLinkBackTrace|websiteSiteClearTrace"], {
    stdio: "inherit",
    env: { ...process.env, BEND_LIFECYCLE_TRACE: trace, BEND_VISITS_TRACE: visitTrace, BEND_SHARED_VISITS:sharedVisits,BEND_LINK_BACK_TRACE:linkBack,BEND_SITE_CLEAR_TRACE:siteClear },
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
  // An existing desktop window can still go Back after migration and reload.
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
  const url='https://example.test/home', tree={id:'old-page',cursor:1,history:['bend://start',url],pinned:true,pinnedURL:url};
  const migrated=restoreWorkspace(JSON.stringify({...initial(),navigation:undefined,workspaces:undefined,
    tabs:[{id:'old',tree,focus:tree.id,chat:false,messages:[]}],active:'old',mru:['old'],favorites:[url],favoritePanes:{[url]:tree.id}}));
  const restored=restoreWorkspace(JSON.stringify(migrated));
  assert.equal(activeTab(restored).pages[0].favoriteID,url);
  assert(tabPinned(activeTab(restored)));
  assert.equal(activeTab(reducer(restored,{type:'back'})).pages[0].address,'bend://start');
  assert.equal(activeTab(restored).pages[0].address,url);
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
