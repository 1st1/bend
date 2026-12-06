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
  const {paneGeometry}=await server.ssrLoadModule("/src/bend/generated/pane-layout.ts");
  const exe=path.join(tmp,"oracle");
  execFileSync("swiftc",["-target",`${os.arch()==="arm64"?"arm64":"x86_64"}-apple-macosx26.0`,
    ...fs.readdirSync(core).filter(f=>f.endsWith(".swift")).map(f=>path.join(core,f)),path.join(site,"scripts/layout-oracle.swift"),"-o",exe]);
  const rows=JSON.parse(execFileSync(exe,{maxBuffer:8*1024*1024}));
  const rect=([[x,y],[width,height]])=>({x,y,width,height});
  const counts={};
  for(const row of rows) {
    const {op,edge,target}=row; counts[op]=(counts[op]??0)+1;
    const [width,height]=row.size??[], size={width,height};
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
        if(!pages.has(id)) pages.set(id,{id,pinned:true,cursor:1,history:["bend://start","https://example.org"]});
        return pages.get(id);
      }
      const {id,axis,fraction,first,second,isAutomatic}=t.split;
      if(input) old.add(id);
      return {id:old.has(id)?id:"fresh",axis,ratio:fraction,a:tree(first,input),b:tree(second,input),isAutomatic};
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
      ops.inserting(ops.removing(base,source.id),source,target,edge,"fresh");
    assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(tree(row.result))),op);
  }
  console.log("Matched compiled BrowseCore:",counts);
} finally { await server.close(); fs.rmSync(tmp,{recursive:true,force:true}); }
