// Optional, macOS only: measure actual SwiftUI and compiled React at identical
// viewport sizes. Geometry observers live in a temporary copy, never in the app.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';

const root=fileURLToPath(new URL('..',import.meta.url));
const swift=fs.readFileSync(path.join(root,'../Sources/Browse/BrowserView.swift'),'utf8');
const start=swift.indexOf('struct StartPage: View {');assert(start>=0);
const view=swift.slice(start,swift.indexOf('\n}',start)+2);
function observed(source,after,key) {
  assert.equal(source.split(after).length,2,`Missing or ambiguous geometry anchor: ${after}`);
  return source.replace(after,`${after}\n.onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { boxes[${key}] = $0 }`);
}
let measured=observed(view,'.accessibilityElement(children: .combine)','shortcut.0');
measured=observed(measured,'.buttonStyle(.plain)','"$button"');
assert(measured.includes('var showsMore = false'));
measured=measured.replace('var showsMore = false','var showsMore = CommandLine.arguments[3] == "expanded"');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bend-swiftui-geometry-'));
let server,browser;
try {
  const main=path.join(tmp,'main.swift'),exe=path.join(tmp,'measure');
  fs.writeFileSync(main,`import SwiftUI
private typealias ViewState<Value> = SwiftUI.State<Value>
enum Chrome { ${swift.match(/static let muted = [^\n]+/)[0]} }
var boxes: [String:CGRect] = [:]
${measured}
let app = NSApplication.shared
let bounds = NSRect(x:0, y:0, width:Double(CommandLine.arguments[1])!, height:Double(CommandLine.arguments[2])!)
let win = NSWindow(contentRect:bounds, styleMask:[.borderless], backing:.buffered, defer:false)
let host = NSHostingView(rootView:StartPage())
win.contentView = host; win.setFrameOrigin(NSPoint(x:-10000,y:0)); win.orderFront(nil)
host.layoutSubtreeIfNeeded(); RunLoop.main.run(until:Date(timeIntervalSinceNow:0.25))
let result = boxes.mapValues { [$0.minX, $0.minY, $0.width, $0.height] }
FileHandle.standardOutput.write(try JSONEncoder().encode(result))
`);
  execFileSync('swiftc',[main,'-o',exe]);
  server=await createServer({root,cacheDir:path.join(tmp,'vite'),server:{host:'127.0.0.1',port:0}});
  await server.listen();
  browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1500,height:1100},reducedMotion:'reduce'});
  for(const [w,h,state] of [[500,680,'collapsed'],[360,720,'collapsed'],[500,900,'expanded']]) {
    const native=JSON.parse(execFileSync(exe,[String(w),String(h),state]));
    await page.goto(server.resolvedUrls.local[0]);
    const screen=page.locator('.canvas [data-reflected-view=StartPage]');
    await screen.evaluate((e,[w,h])=>Object.assign(e.style,{width:`${w}px`,height:`${h}px`}),[w,h]);
    if(state==='expanded') await screen.getByRole('button').evaluate(b=>b.click());
    await page.waitForFunction(h=>document.querySelector('.canvas .swift-scroll > .swift-frame')?.style.minHeight===`${h}px`,h);
    await page.evaluate(()=>document.fonts.ready);
    const dom=await screen.evaluate(e=>{
      const r=e.getBoundingClientRect();
      return Object.fromEntries([...e.querySelectorAll('.swift-hstack[role=group],button')].map(el=>{
        const b=el.getBoundingClientRect();return [el.tagName==='BUTTON'?'$button':el.firstElementChild.textContent,[b.x-r.x,b.y-r.y,b.width,b.height]];
      }));
    });
    assert(Object.keys(dom).length>1);assert.deepEqual(Object.keys(dom).sort(),Object.keys(native).sort());
    const delta=key=>Math.max(...native[key].map((v,i)=>Math.abs(v-dom[key][i])));
    const rows=Object.keys(dom).filter(k=>k!=='$button'), max=Math.max(...rows.map(delta));
    console.log(`${w}×${h} ${state}: ${rows.length} rows, largest frame difference ${max.toFixed(2)} pt; button ${delta('$button').toFixed(2)} pt`);
    // Compare rectangles (not pixels). Allow for system-font advances and SwiftUI snapping.
    assert(max<=2 && delta('$button')<=3,'Reflected frames differ from the native SwiftUI host');
  }
} finally {await browser?.close();await server?.close();fs.rmSync(tmp,{recursive:true,force:true});}
