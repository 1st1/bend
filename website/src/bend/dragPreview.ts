import {dragHeader,dragInset,dragSize,dragResizeSeconds,windowInset} from "./generated/preview-geometry";
import {windowEvent} from '../macos/windowServer';
import {partitionWindow,type Action,type Workspace} from './workspace';

export const desktopFrame=()=>window.frameElement?.matches('iframe[data-bend-window]')?window.frameElement as HTMLIFrameElement:null;
// A guest owns capture and hit testing. Only its inert drag pictures enter
// the desktop document, where the source iframe cannot clip them.
export function dragLayer(frame:HTMLIFrameElement){
  const layer=frame.ownerDocument.createElement('div');layer.className='desktop-tab-ghost bend-surface';
  layer.inert=true;layer.ariaHidden='true';frame.ownerDocument.body.append(layer);return layer;
}
export function floatDragPreview(el:HTMLElement){if(el.showPopover){el.popover='manual';el.showPopover()}}
export function desktopPoint(frame:HTMLIFrameElement,x:number,y:number){const r=frame.getBoundingClientRect();return {x:x+r.left,y:y+r.top}}
export function tearOff(frame:HTMLIFrameElement,point:{x:number;y:number},s:Workspace,id:string,send:(a:Action)=>void,pane?:string){
  const tab=s.workspaces[0].tabs.find(t=>t.id===id);if(!tab || pane&&!tab.pages.some(p=>p.id===pane))return;
  const parts=partitionWindow(s,id,pane),request={...point,workspace:parts?.detached,accepted:false};
  frame.dispatchEvent(new CustomEvent(windowEvent,{detail:{tearOff:request}}));
  if(request.accepted&&parts)send({type:'didTearOff',id,pane});
}

// The mounted canvas is the browser counterpart of the native preview host.
export function previewViewport(shell:HTMLElement){
  const el=shell.querySelector<HTMLElement>('.canvas .pane-layout')??shell;
  return {width:Math.max(1,el.clientWidth),height:Math.max(1,el.clientHeight)};
}

export function sizeDragCard(card:HTMLElement,viewport:{width:number;height:number},expanded:boolean){
  if(card.dataset.expanded===String(expanded))return;
  card.dataset.expanded=String(expanded);
  const {width,height,scale}=dragSize(viewport,expanded);
  Object.assign(card.style,{width:`${width}px`,height:`${height}px`});
  for(const [k,v] of Object.entries({width:`${viewport.width}px`,height:`${viewport.height}px`,scale:String(scale),inset:`${dragInset}px`,header:`${dragHeader}px`,duration:`${dragResizeSeconds}s`}))card.style.setProperty(`--thumb-${k}`,v);
}
export function expandDragCard(frame:HTMLIFrameElement|null,x:number,y:number,previous:boolean){
  if(!frame)return false;
  const doc=frame.ownerDocument,space=doc.querySelector('.desktop-space')?.getBoundingClientRect();
  if(!space||x<space.left||x>=space.right||y<space.top||y>=space.bottom)return false;
  const inset=windowInset(previous);
  return !Array.from(doc.querySelectorAll('.desktop-window')).some(el=>{
    const r=el.getBoundingClientRect();return x>=r.left+inset&&x<r.right-inset&&y>=r.top+inset&&y<r.bottom-inset;
  });
}
