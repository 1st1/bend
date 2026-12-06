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
  server=await createServer({root,cacheDir:tmp, optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},plugins:[{
    name:'scratch-reflection',enforce:'pre',load(id){if(id===root.replace(/\/$/,'')+component)return code;},
  }]});
  const {StartPage}=await server.ssrLoadModule(component);
  const html=renderToStaticMarkup(createElement(StartPage));
  assert.match(html,/gap:37px/);
  assert.match(html,/gap:11px[^>]*><span>Native mutation<\/span><span>Second child<\/span>/);
  assert.match(html,/aria-expanded="true"/);
  fs.writeFileSync(input,prefix+injected.replace('Text("Native mutation")','Text("Native mutation").blur(radius: 2)'));
  assert.throws(()=>compileStartPage(input),/Unsupported SwiftUI in StartPage: blur/);
  console.log('Changed native children, spacing and initial state reached the React DOM; unsupported .blur was rejected.');
} finally {await server?.close();fs.rmSync(tmp,{recursive:true,force:true});}
