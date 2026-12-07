// Mutation experiment: render TSX compiled from a scratch copy of the native
// view. No repository files, native declarations, or checked-in TSX are changed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {compileStartPage} from './swiftui.mjs';
import {compileBrowser} from './swift-browser.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=fs.readFileSync(path.join(root,'../Sources/Browse/BrowserView.swift'),'utf8');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bend-reflect-'));
const input=path.join(tmp,'BrowserView.swift');
const original=source.indexOf('struct StartPage: View {');assert(original>=0);
const prefix=source.slice(0,original), view=source.slice(original);
const injected=view.replace(/VStack\(spacing: \d+\) \{/, 'VStack(spacing: 37) {\n                    HStack(spacing: 11) { Text("Native mutation"); Text("Second child") }')
  .replace('var showsMore = false','var showsMore = true');
assert.notEqual(view,injected);
let server;
try {
  fs.writeFileSync(input,prefix+injected);
  const code=compileStartPage(input);
  const component='/src/bend/generated/StartPage.tsx';
  const chrome='/src/bend/generated/BrowserChrome.tsx';
  const dock='if store.sidebarVisible && store.sidebarSide == .left { dockedSidebar }';
  const modified=source.replace(dock,'').replace('if store.sidebarVisible && store.sidebarSide == .right',dock+'\n            if store.sidebarVisible && store.sidebarSide == .right')
    .replace('store.sidebarWidth >= 160','store.sidebarWidth >= 211').replace('HStack(spacing: 9) {\n                    SidebarTabIcon','HStack(spacing: 17) {\n                    SidebarTabIcon')
    .replace('"Forward · ⌘]"','"Native forward edit"').replace('controller.isStartPage || !controller.canGoForward','!controller.canGoForward');
  fs.writeFileSync(input,modified);
  const pinFile=path.join(tmp,'PinCloseButton.swift');
  fs.writeFileSync(pinFile,fs.readFileSync(path.join(root,'../Sources/Browse/PinCloseButton.swift'),'utf8')
    .replace('"Unpin tab" : "Unpin pane"','"Release tab" : "Release pane"'));
  const compiled=compileBrowser(input,pinFile), row='/src/bend/generated/SidebarRow.tsx';
  const outputs=new Map([[component,code],[chrome,compiled.chrome],[row,compiled.rows]]);
  server=await createServer({root,cacheDir:tmp, optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},plugins:[{
    name:'scratch-reflection',enforce:'pre',load(id){return outputs.get('/'+path.relative(root,id));},
  }]});
  const {StartPage}=await server.ssrLoadModule(component);
  const html=renderToStaticMarkup(createElement(StartPage));
  assert.match(html,/gap:37px/);
  assert.match(html,/gap:11px[^>]*><span>Native mutation<\/span><span>Second child<\/span>/);
  assert.match(html,/aria-expanded="true"/);
  const {BrowserShell,PaneTools}=await server.ssrLoadModule(chrome);
  const draw=(view,props)=>renderToStaticMarkup(createElement(view,props));
  const {SidebarRow,PinClose}=await server.ssrLoadModule(row);
  const sample={id:'a',selected:true,pinned:false,count:2,title:'Sample',width:210};
  assert.doesNotMatch(draw(SidebarRow,sample),/<small>/);
  assert.match(draw(SidebarRow,{...sample,width:211}),/<small>2<\/small>/);
  assert.match(draw(SidebarRow,sample),/gap:17px/);
  for(const tab of [true,false])assert(draw(PinClose,{tab,pinned:true,glyph:()=>null}).includes(`aria-label="Release ${tab?'tab':'pane'}"`));
  console.log('Native row spacing, badge breakpoint and both pin-control labels reached the DOM.');
  const slots={canvas:'C',sidebar:on=>on?'S':'',chat:'T',visible:true};
  assert.equal(draw(BrowserShell,{...slots,side:'left'}),'CST');
  assert.equal(draw(BrowserShell,{...slots,side:'right'}),'TCS');
  const toolbar=draw(PaneTools,{focused:true,start:true,forward:true,pageCount:1});
  const forward=toolbar.match(/<button[^>]*aria-label="Native forward edit"[^>]*>/)?.[0];
  assert(forward && !forward.includes('disabled'));
  console.log('A native window reorder, toolbar label and enabled rule reached the rendered chrome.');
  fs.writeFileSync(input,prefix+injected.replace('Text("Native mutation")','Text("Native mutation").blur(radius: 2)'));
  assert.throws(()=>compileStartPage(input),/Unsupported SwiftUI in StartPage: blur/);
  console.log('Changed native children, spacing and initial state reached the React DOM; unsupported .blur was rejected.');
} finally {await server?.close();fs.rmSync(tmp,{recursive:true,force:true});}
