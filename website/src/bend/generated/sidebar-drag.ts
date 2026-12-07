// Generated from BrowseCore/SidebarDragPolicy.swift by npm run layout:generate.
import {intersection,emptyRect,containsPoint,offsetRect,insetRect,swiftSorted,type Rect} from "../geometry-primitives";
type SidebarDragRow={id:string;frame:Rect;clip:Rect;offset:number};
type SidebarDragHit={kind:"before"|"after"|"join";id:string;frame:Rect};
export function canJoinCanvas(source:string|null,selected:string,zoomed:string|null):boolean {
  return (zoomed === null && selected !== source);
}
export function slotOffset(index:number,source:number,target:number,after:boolean):number {
  if (!((target >= 0) && (source !== target))) return 0;
  const destination = (target - ((source >= 0 && source < target ? 1 : 0)) + ((after ? 1 : 0)));
  if ((index === source)) {
    return (destination - index);
  }
  const base = (index - ((source >= 0 && source < index ? 1 : 0)));
  return (base + ((base >= destination ? 1 : 0)) - index);
}
export function tabPlacement(rows:SidebarDragRow[],point:{x:number;y:number},source:string):SidebarDragHit|null {
  const candidates = swiftSorted(rows.map((row) => ({ id: row.id, frame: intersection(row.frame, row.clip), clip: row.clip, offset: row.offset })).filter((row) => ((row.id !== source && !(emptyRect(row.frame))))), (a, b) => (((a.frame.y + a.frame.height/2) < (b.frame.y + b.frame.height/2))));
  for (const row of candidates) {
    const frame = offsetRect(row.frame, 0, row.offset);
    const zone = insetRect(frame, 0, (frame.height * 0.2));
    if (containsPoint(zone, point)) {
      return { kind: "join", id: row.id, frame: frame };
    }
  }
  for (const row of candidates) {
    if ((point.y < (row.frame.y + row.frame.height/2))) {
      return { kind: "before", id: row.id, frame: row.frame };
    }
  }
  const last = (candidates.at(-1) ?? null);
  if (last == null) return null;
  return { kind: "after", id: last.id, frame: last.frame };
}
export function hoverTarget(join:string|null,source:string,sameWindow:boolean,selected:string,previewed:string|null):string|null {
  if (join != null) {
    return join;
  }
  return (sameWindow && selected === previewed ? source : null);
}
export function hoverDelay(returning:boolean):number {
  return (returning ? 500 : 400);
}
export function acceptsHover(target:string,pending:string|null,source:string,tracking:boolean,sourceExists:boolean,sameWindow:boolean,selected:string,previewed:string|null,join:string|null,targetExists:boolean):boolean {
  if (!(tracking && sourceExists && (target === pending))) return false;
  if ((target === source)) {
    return (sameWindow && selected === previewed);
  }
  return (targetExists && join === target);
}
