// Inventory native integration costs separately from the compiler's entry list.
import fs from 'node:fs';
import {compileApplication,entries} from './swift-application.mjs';
const src=new URL('../../Sources/',import.meta.url);
for (const target of ['Browse','BrowseCore','AI']) {
  const dir=new URL(target+'/',src),imports=new Map(),files=fs.readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.swift'));
  for(const file of files){
    const text=fs.readFileSync(new URL(file,dir),'utf8');
    for(const framework of new Set([...text.matchAll(/^.*?\bimport (\w+)\s*$/gm)].map(m=>m[1]))) imports.set(framework,(imports.get(framework)??0)+1);
  }
  console.log(`${target}: ${files.length} Swift files; direct imports by file: ${[...imports].sort((a,b)=>b[1]-a[1]).map(([k,n])=>`${k} ${n}`).join(', ')}`);
}
compileApplication();
for(const [type,methods] of Object.entries(entries))console.log(`${type}: ${Object.keys(methods).join(', ')}`);
try {compileApplication(undefined,undefined,{AppDelegate:{applicationDidFinishLaunching:'void'}});console.log('Full AppKit launch callback emitted; host linkage still requires verification.');}
catch(e){console.log(`Full AppKit launch callback probe: ${e.message}. Web launch runs the reflected no-argv main and restoreBrowserWindows with a JS delegate callback.`);}
