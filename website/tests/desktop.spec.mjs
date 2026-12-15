import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {splitRight} from './workspace-controls.mjs';

for(const host of ['playground','desktop'])test(`${host}: Escape after pane-title hover keeps the previewed tab without transferring panes`,async({page})=>{
  const desktop=host==='desktop';
  await page.goto(desktop?'/?app':'/');
  const doc=desktop?page.frameLocator('.desktop-window iframe'):page;
  const win=doc.locator('.browser'),leaves=win.locator('.canvas .tree-leaf');
  const paneIDs=()=>leaves.evaluateAll(nodes=>nodes.map(n=>n.dataset.pane));
  const allTabs=()=>win.locator('[data-tab-slot]').evaluateAll(nodes=>nodes.map(n=>n.dataset.tabSlot));
  const command=name=>page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  const address=doc.getByLabel('Address or search');
  if(desktop)await address.press('Escape');
  const ids=[],ownership=[],zoom=[];
  for(let i=0;i<2;i++){
    if(i && desktop){await command('New Tab');await address.fill('bend://guide');await address.press('Enter')}
    if(i && !desktop)await win.locator('[data-tab-slot="reading"] .tab-select').click();
    if(desktop){await command('Split Right');await address.fill('https://atlas.example/ridge');await address.press('Enter')}
    else await splitRight(page);
    await expect(leaves).toHaveCount(2);
    ids.push(await win.getAttribute('data-tab'));ownership.push(await paneIDs());
    const active=win.locator('.pane.active');await active.locator('.pane-name').hover();
    await active.getByRole('button',{name:/Maximize pane/}).click();
    await expect(leaves).toHaveCount(1);zoom.push((await paneIDs())[0]);
  }
  const tabsBefore=await allTabs(),row=i=>win.locator(`[data-tab-slot="${ids[i]}"]`);
  await row(0).locator('.tab-select').click();await expect.poll(paneIDs).toEqual([zoom[0]]);
  const handle=win.locator('.pane.active .pane-name');await handle.hover();await page.mouse.down();
  const target=await row(1).boundingBox();await page.mouse.move(target.x+60,target.y+target.height/2);
  await expect(win).toHaveAttribute('data-tab',ids[1]);await expect.poll(paneIDs).toEqual(ownership[1]);
  await expect(win).toHaveAttribute('data-drag-kind','pane');
  await page.keyboard.press('Escape');
  await expect(win).not.toHaveAttribute('data-drag-kind','pane');
  await expect(win).toHaveAttribute('data-tab',ids[1]);
  await page.mouse.up();
  const [selected,sourceZoom,destinationZoom]=JSON.parse(readFileSync(new URL('./fixtures/pane-hover-zoom.json',import.meta.url))).escapedAfterPreview;
  await expect(win).toHaveAttribute('data-tab',selected==='destination'?ids[1]:ids[0]);
  await expect.poll(paneIDs).toEqual(destinationZoom==='none'?ownership[1]:[zoom[1]]);
  expect(await allTabs()).toEqual(tabsBefore);
  // Inspect the inactive source only after asserting selection on mouse-up.
  await row(0).locator('.tab-select').click();
  await expect.poll(paneIDs).toEqual(sourceZoom==='source-pane'?[zoom[0]]:ownership[0]);
  await handle.hover();await win.getByRole('button',{name:/Restore split layout/}).click();
  await expect.poll(paneIDs).toEqual(ownership[0]);
});

for(const kind of ['pane','tab'])test(`${kind} hover zoom on cancellation, destination preview and return`,async({page})=>{
  const states=JSON.parse(readFileSync(new URL(`./fixtures/${kind}-hover-zoom.json`,import.meta.url)));
  await page.goto('/?app');
  const frame=page.frameLocator('.desktop-window iframe'),address=frame.getByLabel('Address or search');
  const command=name=>page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  await address.press('Escape');
  const ids=[],panes=[];
  for(const url of ['https://atlas.example/ridge','https://field.example/notes']){
    if(ids.length){await command('New Tab');await address.fill('bend://guide');await address.press('Enter')}
    await command('Split Right');await address.fill(url);await address.press('Enter');
    await command('Zoom Pane');
    ids.push(await frame.locator('.browser').getAttribute('data-tab'));
    panes.push(await frame.locator('.tree-leaf:has([data-zoomed])').getAttribute('data-pane'));
  }
  const slots=ids.map(id=>frame.locator(`[data-tab-slot="${id}"]`)),source=slots[0].locator('.tab-select');
  await source.click();
  async function check(phase){
    await expect.poll(()=>page.evaluate(({ids,panes})=>{
      const s=JSON.parse(sessionStorage.getItem('bend.desktop.v1.window.'+JSON.parse(sessionStorage.getItem('bend.desktop.v1.windows'))[0]));
      const zoom=(i,label)=>s.zooms?.[ids[i]]===panes[i]?label:s.zooms?.[ids[i]]??'none';
      return [s.selectedTab===ids[0]?'source':s.selectedTab===ids[1]?'destination':s.selectedTab,zoom(0,'source-pane'),zoom(1,'destination-pane')];
    },{ids,panes})).toEqual(states[phase]);
  }
  const handle=kind==='pane'?frame.locator('.pane.active .pane-name'):source;
  const from=await handle.boundingBox(),row=await slots[1].boundingBox(),x=row.x+60,y=row.y+row.height/2;
  async function arm(){
    await page.mouse.move(from.x+25,from.y+from.height/2);await page.mouse.down();
    await page.mouse.move(x,y);await expect(slots[1].locator('.tabrow')).toHaveAttribute('data-placement','join');
  }
  await check('initial');await arm();await check('armed');
  await page.keyboard.press('Escape');await page.mouse.up();await page.waitForTimeout(600);await check('canceled');
  await arm();await check('previewed');
  if(kind==='tab'){await page.mouse.move(x,y+row.height);await check('returnPending')}
  else {const r=await slots[0].boundingBox();await page.mouse.move(r.x+60,r.y+r.height/2)}
  await check('returned');
  await page.keyboard.press('Escape');await page.mouse.up();
});

test('native menu actions route to the key window; sessions restore independently and pins veto close',async({page})=>{
  await page.goto('/?app');
  const commands=page.getByRole('navigation',{name:'Application commands'});
  const command=name=>commands.getByRole('button',{name,exact:true}).click();
  const frame=i=>page.frameLocator('.desktop-window iframe').nth(i);
  const first=frame(0),second=frame(1);
  await expect(first.getByLabel('Address or search')).toBeVisible();
  await first.getByLabel('Address or search').press('Escape');
  await command('Split Right');
  await expect(first.locator('.canvas .pane')).toHaveCount(2);
  await first.getByLabel('Address or search').press('Escape');
  await expect(first.locator('.canvas .pane')).toHaveCount(1);
  await command('Split Right');
  await first.getByLabel('Address or search').fill('bend://guide');
  await first.getByLabel('Address or search').press('Enter');
  await command('New Window');
  await expect(second.getByLabel('Address or search')).toBeVisible();
  await second.getByLabel('Address or search').press('Escape');
  await expect(second.locator('.canvas .pane')).toHaveCount(1);
  await command('New Tab');
  await expect(second.locator('.tabrow')).toHaveCount(2);
  await expect(first.locator('.tabrow')).toHaveCount(1);
  await second.getByLabel('Address or search').press('Escape');
  await expect(second.locator('.tabrow')).toHaveCount(1);
  await command('New Tab');
  await second.getByLabel('Address or search').fill('bend://guide');
  await second.getByLabel('Address or search').press('Enter');
  await page.getByLabel('Active window').selectOption({label:'Window 1'});
  // The selector has DOM focus in the parent document. Chrome must reflect
  // the key Bend window even when neither guest document owns keyboard input.
  await expect(first.locator('.browser')).toHaveAttribute('data-key','true');
  await expect(second.locator('.browser')).toHaveAttribute('data-key','false');
  await expect(second.locator('.tabrow.selected')).toHaveCSS('box-shadow','none');
  await expect(second.locator('.side-head .lights i').first()).toHaveCSS('box-shadow','none');
  await expect(first.locator('.side-head .lights i').first()).toHaveCSS('background-color','rgb(255, 95, 87)');
  await command('Split Below');
  await expect(first.locator('.canvas .pane')).toHaveCount(3);
  await page.getByLabel('Active window').selectOption({label:'Window 2'});
  await expect(first.locator('.browser')).toHaveAttribute('data-key','false');
  await expect(second.locator('.browser')).toHaveAttribute('data-key','true');
  await second.locator('.tabrow.selected .tab-select').click({modifiers:['Alt']});
  await command('Close Window');
  await expect(page.getByRole('status')).toContainText('Unpin');
  await page.reload();
  await expect(first.locator('.canvas .pane')).toHaveCount(3);
  await expect(second.locator('.tabrow')).toHaveCount(2);
  await second.getByRole('button',{name:'Unpin tab',exact:true}).click();
  await command('Close Window');
  await expect(page.locator('.desktop-window')).toHaveCount(1);
  await command('Close Tab');
  await expect(first.locator('.canvas .pane')).toHaveCount(1);
  await command('Reopen Closed Pane or Tab');
  await expect(first.locator('.canvas .pane')).toHaveCount(3);
  await expect(commands.getByRole('button',{name:'Reopen Closed Pane or Tab'})).toBeDisabled();
});

test('a link window opens alongside its source in the simulated desktop',async({page})=>{
  await page.goto('/?app');
  const frame=i=>page.frameLocator('.desktop-window iframe').nth(i);
  const address=frame(0).getByLabel('Address or search');await address.fill('https://field.example/notes');await address.press('Enter');
  await frame(0).getByRole('button',{name:'Open the ridge survey'}).click({button:'right'});
  await frame(0).getByRole('menuitem',{name:'Open Link in New Window'}).click();
  await expect(frame(1).locator('.pane.active h2')).toContainText('North traverse');
  await expect(frame(0).locator('.pane.active h2')).toContainText('Reading');
  await page.reload();
  await expect(frame(1).locator('.pane.active h2')).toContainText('North traverse');
});

test('desktop tab tear-off crosses the frame, cancels, then moves the split tab intact',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await page.goto('/?app');
  const windows=page.locator('.desktop-window'),frame=i=>page.frameLocator('.desktop-window iframe').nth(i),first=frame(0);
  await page.getByRole('button',{name:'Open Location…'}).click();
  const address=first.getByLabel('Address or search');await address.press('Escape');
  await page.getByRole('button',{name:'New Tab',exact:true}).click();await address.fill('https://field.example/notes');await address.press('Enter');
  await page.getByRole('button',{name:'Split Right'}).click();await address.fill('https://atlas.example/ridge');await address.press('Enter');
  const row=first.locator('.tabrow.selected .tab-select');const id=await first.locator('.browser').getAttribute('data-tab');
  async function lift(){const r=await row.boundingBox(),w=await windows.first().boundingBox();await page.mouse.move(r.x+40,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+60,r.y+r.height/2,{steps:4});await page.mouse.move(w.x+w.width+90,w.y+175,{steps:16});await expect(page.locator('.desktop-tab-ghost .detached-tab-card')).toBeVisible()}
  await lift();
  const preview=page.locator('.desktop-tab-ghost .detached-viewport');
  await expect(preview.locator('.preview-page.journal h2')).toContainText('Reading');
  await expect(preview.locator('.preview-page.atlas svg[aria-label="Topographic map of the north traverse"]')).toBeVisible();
  const canvas=await first.locator('.canvas .pane-layout').boundingBox();
  await expect.poll(async()=>{const r=await preview.boundingBox();return r.width/r.height}).toBeCloseTo(canvas.width/canvas.height,2);
  await page.keyboard.press('Escape');await page.mouse.up();await expect(windows).toHaveCount(1);await expect(first.locator('.tabrow')).toHaveCount(2);
  // Reject the manifest write after both window snapshots were staged.
  // Neither the live source nor its reload data should acknowledge that drop.
  await lift();
  const before=await page.evaluate(()=>{
    const snapshot={...sessionStorage},write=Storage.prototype.setItem;
    let count=0;Storage.prototype.setItem=function(key,value){
      if(++count===3){Storage.prototype.setItem=write;throw new DOMException('Full','QuotaExceededError')}
      return write.call(this,key,value);
    };
    return snapshot;
  });
  await page.mouse.up();await expect(page.locator('.desktop-tab-ghost')).toHaveCount(0);
  await expect(windows).toHaveCount(1);await expect(first.locator('.tabrow')).toHaveCount(2);
  expect(await page.evaluate(()=>({...sessionStorage}))).toEqual(before);
  await lift();await page.mouse.up();await expect(windows).toHaveCount(2);await expect(page.locator('.desktop-tab-ghost')).toHaveCount(0);
  await expect(first.locator('.tabrow')).toHaveCount(1);await expect(frame(1).locator('.browser')).toHaveAttribute('data-tab',id);await expect(frame(1).locator('.pane')).toHaveCount(2);
  await expect(frame(1).locator('.pane.active h2')).toContainText('North traverse');
  await page.reload();await expect(frame(1).locator('.pane')).toHaveCount(2);await expect(first.locator('.tabrow')).toHaveCount(1);
});

test('tear-off distinguishes a second window from empty desktop',async({page})=>{
  await page.setViewportSize({width:2300,height:920});await page.goto('/?app');
  const windows=page.locator('.desktop-window'),frame=i=>page.frameLocator('.desktop-window iframe').nth(i);
  const source=frame(0),other=frame(1);
  await source.getByLabel('Address or search').press('Escape');
  await page.getByRole('button',{name:'Split Right'}).click();
  await source.getByLabel('Address or search').fill('https://atlas.example/ridge');
  await source.getByLabel('Address or search').press('Enter');
  await page.getByRole('button',{name:'New Window',exact:true}).click();
  await other.getByLabel('Address or search').press('Escape');
  await windows.nth(1).evaluate(el=>el.style.translate='1030px 0');
  const handle=source.locator('.pane.active .pane-name');
  const owners=async()=>Promise.all(Array.from({length:await windows.count()},(_,i)=>
    frame(i).locator('.canvas .tree-leaf').evaluateAll(nodes=>nodes.map(n=>n.dataset.pane))));
  const initial=await owners(),moving=await handle.locator('xpath=ancestor::*[@data-pane][1]').getAttribute('data-pane');
  async function release(x,y){
    const r=await handle.boundingBox();await page.mouse.move(r.x+15,r.y+r.height/2);await page.mouse.down();
    await page.mouse.move(x,y,{steps:12});await expect(page.locator('.desktop-tab-ghost .pane-drag-card')).toBeVisible();
    await page.mouse.up();await expect(page.locator('.desktop-tab-ghost')).toHaveCount(0);
  }
  const pane=await other.locator('.pane').boundingBox(),row=await other.locator('.tab-select').boundingBox();
  for(const [x,y] of [[pane.x+pane.width-3,pane.y+pane.height/2],[row.x+row.width/2,row.y+row.height/2],[pane.x+pane.width/2,pane.y+pane.height/2]]){
    await release(x,y);expect(await owners()).toEqual(initial);
  }
  await release(2180,790);await expect(windows).toHaveCount(3);
  await expect(frame(2).locator('.canvas .tree-leaf')).toHaveAttribute('data-pane',moving);
  const final=[initial[0].filter(id=>id!==moving),initial[1],[moving]];
  expect(await owners()).toEqual(final);
  await page.reload();await expect(frame(2).locator('.canvas .tree-leaf')).toHaveAttribute('data-pane',moving);
  expect(await owners()).toEqual(final);
});

test('a fast drag out with one tab moves its existing window',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await page.goto('/?app');
  const box=page.locator('.desktop-window'),guest=page.frameLocator('.desktop-window iframe');
  await page.getByRole('button',{name:'Open Location…'}).click();await guest.getByLabel('Address or search').press('Escape');
  const start=await box.boundingBox(),row=await guest.locator('.tab-select').boundingBox();
  await page.mouse.move(row.x+24,row.y+row.height/2);await page.mouse.down();
  await page.mouse.move(start.x+start.width+80,start.y+160);
  await expect(page.locator('.desktop-tab-ghost .detached-tab-card')).toBeVisible();
  await page.mouse.up();
  await expect(box).toHaveCount(1);await expect.poll(async()=>(await box.boundingBox()).x).toBeGreaterThan(start.x);
});


test('pane thumbnail and source split survive crossing the desktop window edge',async({page})=>{
  await page.setViewportSize({width:1440,height:900});await page.goto('/?app');
  const frame=i=>page.frameLocator('.desktop-window iframe').nth(i),source=frame(0),windows=page.locator('.desktop-window');
  await page.getByRole('button',{name:'Open Location…'}).click();
  const input=source.getByLabel('Address or search');await input.fill('https://field.example/notes');await input.press('Enter');
  await page.getByRole('button',{name:'Split Right'}).click();await input.fill('https://atlas.example/ridge');await input.press('Enter');
  // The drag snapshot clones the mounted pane, so wait for its map before lifting.
  await expect(source.locator('.pane.active .map svg[role=img]')).toBeVisible();
  const name=source.locator('.pane.active .pane-name'),win=await windows.first().boundingBox();
  const ghost=page.locator('.desktop-tab-ghost .pane-drag-card');
  async function lift(){const r=await name.boundingBox();await page.mouse.move(r.x+20,r.y+r.height/2);await page.mouse.down();
    await page.mouse.move(win.x+win.width+150,win.y+180,{steps:10});
    await expect(ghost).toBeVisible();
    await expect(ghost.locator('.map svg[role=img]')).toBeVisible();
    expect((await ghost.boundingBox()).x).toBeGreaterThan(win.x+win.width);
  }
  await lift();await page.keyboard.press('Escape');await page.mouse.up();await expect(ghost).toHaveCount(0);
  await expect(source.locator('.canvas .pane')).toHaveCount(2);await expect(windows).toHaveCount(1);
  await lift();await page.mouse.up();await expect(windows).toHaveCount(2);
  await expect(source.locator('.canvas .pane')).toHaveCount(1);await expect(source.locator('.pane.active h2')).toContainText('Reading');
  await expect(frame(1).locator('.canvas .pane')).toHaveCount(1);await expect(frame(1).locator('.pane.active h2')).toContainText('North traverse');
  async function visit(i,url){
    await page.getByLabel('Active window').selectOption({label:`Window ${i+1}`});
    await page.getByRole('button',{name:'Open Location…'}).click();
    const address=frame(i).getByLabel('Address or search');await address.fill(url);await address.press('Enter');
    await expect(address).toHaveCount(0);
  }
  const history=i=>frame(i).locator('.nativepage .bookmarks [data-link-url]');
  const ordered=async(i,urls)=>await expect.poll(()=>history(i).evaluateAll(els=>els.map(el=>el.dataset.linkUrl))).toEqual(urls);
  let urls=['https://atlas.example/ridge','https://field.example/notes'];
  for(const i of [0,1]){await visit(i,'bend://history');await ordered(i,urls)}
  for(const [i,url] of [[0,'https://hacker-notes.example/'],[1,'https://field.example/library']]){
    await visit(i,url);urls=[url,...urls];await ordered(1-i,urls);
    await visit(i,'bend://history');await ordered(i,urls);
  }
  await page.reload();
  for(const i of [0,1])await ordered(i,urls);
});
