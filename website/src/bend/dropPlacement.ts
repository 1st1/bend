import {edgeAt, previewRect, type Edge} from "./generated/pane-ops";

export function hitEdge(pane:HTMLElement, x:number, y:number) {
  const r = pane.getBoundingClientRect();
  return edgeAt({x:x-r.left,y:y-r.top},{width:r.width,height:r.height});
}
export function paintPlacement(marker:HTMLElement, host:HTMLElement, edge:Edge) {
  const width=host.clientWidth, height=host.clientHeight;
  const r=previewRect(edge,{width,height});
  marker.className=`drop-zone ${edge}`;
  marker.style.inset=`${r.y}px ${width-r.x-r.width}px ${height-r.y-r.height}px ${r.x}px`;
  if(marker.parentElement!==host) host.append(marker);
}
