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
