import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createServer} from "vite";

const site=fileURLToPath(new URL("../",import.meta.url)), core=path.join(site,"../Sources/BrowseCore");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"bend-layout-ops-"));
const server=await createServer({root:site,server:{middlewareMode:true,hmr:false,watch:null}});
try {
  const ops=await server.ssrLoadModule("/src/bend/generated/pane-ops.ts");
  const {partitionWindow}=await server.ssrLoadModule("/src/bend/sessionHost.ts");
  const {serializeWorkspace,restoreWorkspace}=await server.ssrLoadModule("/src/bend/restoreWorkspace.ts");
  const drag=await server.ssrLoadModule("/src/bend/generated/sidebar-drag.ts");
  const {paneGeometry}=await server.ssrLoadModule("/src/bend/generated/pane-layout.ts");
  const {reducer,initial,makeTab,leaves}=await server.ssrLoadModule("/src/bend/workspace.ts");
  const exe=path.join(tmp,"oracle");
  execFileSync("swiftc",["-target",`${os.arch()==="arm64"?"arm64":"x86_64"}-apple-macosx26.0`,
    ...fs.readdirSync(core).filter(f=>f.endsWith(".swift")).map(f=>path.join(core,f)),path.join(site,"scripts/layout-oracle.swift"),"-o",exe]);
  const rows=JSON.parse(execFileSync(exe,{maxBuffer:8*1024*1024}));
  const rect=([[x,y],[width,height]])=>({x,y,width,height});
  const counts={};
  for(const row of rows) {
    const {op,edge,target}=row; counts[op]=(counts[op]??0)+1;
    const [width,height]=row.size??[], size={width,height};
    if(op==='tearOffRoute'){assert.equal(drag.permitsTearOff(...row.flags),row.ok);continue}
    if(op==='paneCanvas'){
      const [same,...facts]=row.flags;assert.equal(drag.acceptsPaneCanvas('source',same?'source':'target',...facts),row.ok);continue;
    }
    if(op==='paneHover'){const [a,b,c]=row.flags;assert.equal(drag.paneHoverDelay('target',a?'target':'source',b?'target':'other',c),row.delay);assert.equal(drag.acceptsPaneHover(a,b,c),row.accept);continue}
    if(op==='paneSequence'){
      let held=null;for(const e of row.events){const [x,y]=e.point;
        const hit=drag.panePlacement(e.rows.map(r=>({...r,frame:rect(r.frame),clip:rect(r.clip)})),{x,y},7,41,held);
        assert.deepEqual(hit,e.kind?{kind:e.kind,id:e.id,frame:rect(e.frame)}:null);held=hit?.kind==='join'?null:hit;
      }continue;
    }
    if(op==='tabPlacement'){
      const [x,y]=row.point,hit=drag.tabPlacement(row.rows.map(r=>({...r,frame:rect(r.frame),clip:rect(r.clip)})),{x,y},row.source);
      assert.deepEqual(hit,row.kind?{kind:row.kind,id:row.id,frame:rect(row.frame)}:null);continue;
    }
    if(op==='tabOffsets'){assert.deepEqual(row.offsets.map((_,i)=>drag.slotOffset(i,row.sourceIndex,row.targetIndex,row.after)),row.offsets);continue}
    if(op==='tabHover'){
      const [, ,source, , ,sameWindow,selected,previewed,join]=row.args;
      assert.equal(drag.acceptsHover(...row.args),row.accept);
      assert.equal(drag.hoverTarget(join,source,sameWindow,selected,previewed),row.armed);continue;
    }
    if(op==="edge") {
      const [x,y]=row.point;
      assert.equal(ops.edgeAt({x,y},size),edge);
      if(edge) assert.deepEqual(ops.previewRect(edge,size),rect(row.frame));
      continue;
    }
    // Keep original split IDs; only fresh UUIDs correspond to the reducer's serial ID.
    const old=new Set(), pages=new Map();
    function tree(t,input=false) {
      if(!t) return null;
      if(t.pane) {
        const id=t.pane._0;
        if(!pages.has(id)) pages.set(id,{id,isPinned:true,pinnedAddress:"https://example.org",address:"https://example.org"});
        return {id};
      }
      const {id,axis,fraction,first,second,isAutomatic}=t.split;
      if(input) old.add(id);
      return {id:old.has(id)?id:"fresh",axis,ratio:fraction,a:tree(first,input),b:tree(second,input),...(isAutomatic===undefined?{}:{isAutomatic})};
    }
    if(op==='selectionSequence'){
      let state={...initial(),selectedTab:row.tabs[0],mru:row.initial,workspaces:[{id:'workspace',tabs:row.tabs.map(id=>makeTab(id,{id,address:'bend://start'}))}]};
      for(const event of row.events){
        state=reducer(state,{type:'select',id:event.target});
        assert.equal(state.selectedTab,event.selected);assert.deepEqual(state.mru,event.order);
      }
      continue;
    }
    if(op==='windowOwnership'){
      const decode=t=>({...makeTab(t.id,t.pages[0]),...t,layout:tree(t.layout,true)});
      const tabViews=tabs=>tabs.map(t=>({id:t.id,pages:t.pages.map(p=>p.id),layout:t.layout,focus:t.focusedPane,command:t.commandClickPaneID??null}));
      const tabs=row.initial.workspaces[0].tabs.map(decode),sourceTab=tabs.find(t=>t.id===row.tab);
      const nav=Object.fromEntries(tabs.flatMap(t=>t.pages.map(p=>[p.id,{history:['https://prior.example',p.address],cursor:1}])));
      const state={...initial(),workspaces:[{id:'workspace',tabs}],selectedTab:row.initial.selectedTab,mru:tabs.map(t=>t.id),navigation:nav,zooms:{[row.tab]:sourceTab.focusedPane}};
      const pendingTab=row.initial.selectedTab===row.tab?sourceTab:tabs.find(t=>t.id===row.initial.selectedTab);
      state.pendingEntry={tabID:pendingTab.id,paneID:pendingTab.pages[0].id,kind:{type:'tab',previous:tabs.at(-1).id},previousZoom:null};
      const before=JSON.stringify(state),plan=partitionWindow(state,row.tab,row.pane??undefined);
      assert.equal(JSON.stringify(state),before,'staging must leave source unchanged');
      if(!row.ok){assert.equal(plan,null);continue}
      assert.equal(plan.kind,row.movesWindow?'move':'transfer');
      const moved=row.destination.workspaces[0].tabs[0].pages.map(p=>p.id);
      const windows=[[plan.detached,row.destination]];
      if(plan.kind==='transfer'){
        assert.deepEqual(plan.source.pendingEntry,moved.includes(state.pendingEntry.paneID)?null:state.pendingEntry);
        windows.push([plan.source,row.source]);
      }
      for(const [actual,expected] of windows){
        const restored=restoreWorkspace(serializeWorkspace(actual)),want=expected.workspaces[0].tabs.map(decode);
        if(actual===plan.detached && row.pane){assert(!tabs.some(t=>t.id===actual.selectedTab));want[0].id=actual.selectedTab}
        assert.deepEqual(tabViews(restored.workspaces[0].tabs),tabViews(want));
        assert.equal(restored.selectedTab,actual===plan.detached?want[0].id:expected.selectedTab);
        assert.deepEqual(Object.keys(restored.navigation).sort(),want.flatMap(t=>t.pages.map(p=>p.id)).sort());
        for(const [id,value] of Object.entries(restored.navigation))assert.deepEqual(value,nav[id]);
        assert(!restored.zooms[row.tab]);
      }
      continue;
    }
    if(op==="transactions") {
      const tabs=row.initial.workspaces[0].tabs.map(t=>{
        const layout=tree(t.layout,true);
        return {...makeTab(t.id,pages.get(leaves(layout)[0].id)),pages:t.pages.map(p=>pages.get(p.id)),layout,focusedPane:t.focusedPane};
      });
      let state={...initial(),workspaces:[{id:row.initial.workspaces[0].id,tabs}],selectedTab:row.initial.selectedTab,mru:tabs.map(t=>t.id)};
      const tabIDs=new Map(tabs.map(t=>[t.id,t.id])), splitIDs=new Map([...old].map(id=>[id,id]));
      function compareTree(web,native) {
        if(native.pane) return assert.equal(web.id,native.pane._0);
        const split=native.split;
        if(!splitIDs.has(split.id)) {
          assert(![...splitIDs.values()].includes(web.id),"new split reused an ID");
          splitIDs.set(split.id,web.id);
        }
        assert.deepEqual([web.id,web.axis,web.ratio,web.isAutomatic],[splitIDs.get(split.id),split.axis,split.fraction,split.isAutomatic]);
        compareTree(web.a,split.first); compareTree(web.b,split.second);
      }
      for(const {action,expected} of row.steps) {
        const event={...action};
        for(const k of ["anchor","from","to"]) event[k]=tabIDs.get(event[k]) ?? event[k];
        state=reducer(state,event);
        const nativeTabs=expected.workspaces[0].tabs;
        for(const t of nativeTabs) if(!tabIDs.has(t.id)) {
          assert.equal(event.type,"detach");
          assert(![...tabIDs.values()].includes(state.selectedTab),"detach reused a tab ID");
          tabIDs.set(t.id,state.selectedTab);
        }
        assert.equal(state.selectedTab,tabIDs.get(expected.selectedTab));
        assert.deepEqual(state.workspaces[0].tabs.map(t=>t.id),nativeTabs.map(t=>tabIDs.get(t.id)));
        assert(state.mru.every(id=>state.workspaces[0].tabs.some(t=>t.id===id)));
        nativeTabs.forEach((t,i)=>{
          const web=state.workspaces[0].tabs[i];
          web.pages.forEach(p=>assert.equal(p,pages.get(p.id),"transfers must retain the live page"));
          assert.equal(web.focusedPane,t.focusedPane);
          assert.deepEqual(leaves(web.layout).map(p=>p.id).sort(),t.pages.map(p=>p.id).sort());
          compareTree(web.layout,t.layout);
        });
      }
      counts[op]=row.steps.length;
      continue;
    }
    const base=tree(row.layout,true);
    if(op==="overflow") {
      const g=paneGeometry(base,size);
      assert.deepEqual(ops.overflowPlacement(base,g.panes,size),{
        clipped:row.clipped,regions:row.regions.map(r=>({...r,frame:rect(r.frame)}))});
      continue;
    }
    const source=tree(row.source,true);
    const actual=op==="remove"?ops.removing(base,target):
      op==="split"?ops.splitting(base,target,source,"vertical","fresh"):
      op==="insert"?ops.inserting(base,source,target,edge,"fresh"):
      op==="join"?ops.joinRoot({layout:base},{layout:source},edge,"fresh"):
      ops.moving(base,source.id,target,edge,"fresh");
    assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(tree(row.result))),op);
  }
  console.log("Matched compiled BrowseCore:",counts);
} finally { await server.close(); fs.rmSync(tmp,{recursive:true,force:true}); }
