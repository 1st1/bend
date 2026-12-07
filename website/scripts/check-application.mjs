// Mutate native application decisions, compile them, run the actual outputs at
// their JS host ABI. Editing/patching the checked-in TypeScript would not pass.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {compileApplication} from './swift-application.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bend-app-probe-'));
const change=(file,before,after)=>{
  const text=fs.readFileSync(path.join(root,'../Sources',file),'utf8');
  assert.equal(text.split(before).length,2,'Mutation anchor changed: '+file);
  const out=path.join(tmp,path.basename(file));fs.writeFileSync(out,text.replace(before,after));return out;
};
let server;
try {
  const session=change('BrowseCore/Session.swift','pages.append(page); focusedPane = page.id','pages.append(page); focusedPane = source');
  const delegate=change('Browse/BrowseApp.swift','func splitRight() { store.split(.horizontal) }','func splitRight() { store.split(.vertical) }');
  const module=compileApplication(session,delegate),url='/src/bend/generated/application.ts';
  server=await createServer({root,cacheDir:tmp,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},plugins:[{
    name:'native-app-mutation',enforce:'pre',load(id){if(id===path.join(root,url))return module;},
  }]});
  const app=await server.ssrLoadModule(url);
  const w=await server.ssrLoadModule('/src/bend/workspace.ts');
  let state=w.initial();const tab=()=>w.activeTab(state);
  app.menu_splitRight({store:{split(axis){state=w.reducer(state,{type:'split',axis,url:'bend://start'})}}});
  assert.equal(tab().layout.axis,'vertical');assert.equal(tab().focusedPane,'notes');assert.equal(w.leaves(tab().layout).length,2);
  console.log('Changed Swift menu axis and session focus reached the running workspace reducer without editing its JS host.');
} finally {await server?.close();fs.rmSync(tmp,{recursive:true,force:true});}
