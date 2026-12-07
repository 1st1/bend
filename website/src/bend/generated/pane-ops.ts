// Generated from BrowseCore/{Session,PaneDropEdge,PaneGeometry}.swift by npm run layout:generate.
import type { Axis, Tree, PaneID } from "../workspace";
import { containsPoint, emptyRect, intersection, isDisjoint, nullRect, swiftMin, union, type Rect, type Size } from "../geometry-primitives";
export type Edge = "left" | "right" | "top" | "bottom";
export function axis(layout: Edge): Axis {
  return (layout === "left" || layout === "right" ? "horizontal" : "vertical");
}
export function isBefore(layout: Edge): boolean {
  return (layout === "left" || layout === "top");
}
export function edgeAt(point: {x:number;y:number}, size: Size): Edge | null {
  if (!((size.width > 0) && (size.height > 0) && containsPoint({ x: 0, y: 0, ...size }, point))) return null;
  const x = (point.x / size.width);
  const y = (point.y / size.height);
  const distances = [["left", x] as const, ["right", (1 - x)] as const, ["top", y] as const, ["bottom", (1 - y)] as const];
  return (swiftMin(distances, ($0, $1) => (($0[1] < $1[1])))?.[0] ?? null);
}
export function previewRect(edge: Edge, size: Size): Rect {
  switch (edge) {
    case "left": return { x: 0, y: 0, width: (size.width / 2), height: size.height };
    case "right": return { x: (size.width / 2), y: 0, width: (size.width / 2), height: size.height };
    case "top": return { x: 0, y: 0, width: size.width, height: (size.height / 2) };
    case "bottom": return { x: 0, y: (size.height / 2), width: size.width, height: (size.height / 2) };
  }
}
export function splitting(layout: Tree, target: string, newID: PaneID, axis: Axis, splitID: string): Tree {
  if (!("axis" in layout)) {
    const id = layout.id;
    return (id === target ? { id: splitID, axis: axis, ratio: 0.5, a: layout, b: newID } : layout);
  } else {
    const id = layout.id;
    const direction = layout.axis;
    const fraction = layout.ratio;
    const first = layout.a;
    const second = layout.b;
    const automatic = layout.isAutomatic;
    return { id: id, axis: direction, ratio: fraction, a: splitting(first, target, newID, axis, splitID), b: splitting(second, target, newID, axis, splitID), isAutomatic: automatic };
  }
}
export function moving(layout:Tree,source:string,target:string,edge:Edge,splitID:string):Tree|null {
  if (!((source !== target))) return null;
  if (!(paneIDs(layout).includes(source))) return null;
  if (!(paneIDs(layout).includes(target))) return null;
  const remaining = removing(layout, source);
  if (remaining == null) return null;
  return insertingID(remaining, source, target, edge, splitID);
}
export function removing(layout: Tree, target: string): Tree | null {
  if (!("axis" in layout)) {
    const id = layout.id;
    return (id === target ? null : layout);
  } else {
    const id = layout.id;
    const axis = layout.axis;
    const fraction = layout.ratio;
    const first = layout.a;
    const second = layout.b;
    const automatic = layout.isAutomatic;
    const a = removing(first, target);
    const b = removing(second, target);
    if (a != null && b != null) {
      return { id: id, axis: axis, ratio: fraction, a: a, b: b, isAutomatic: automatic };
    }
    return (a ?? b);
  }
}
export function replacingNode(layout: Tree, target: string, transform: (node: Tree)=>Tree): Tree | null {
  if (!("axis" in layout)) {
    const id = layout.id;
    return (id === target ? transform(layout) : null);
  } else {
    const id = layout.id;
    const axis = layout.axis;
    const fraction = layout.ratio;
    const first = layout.a;
    const second = layout.b;
    const automatic = layout.isAutomatic;
    if ((id === target)) {
      return transform(layout);
    }
    {
      const next = replacingNode(first, target, transform);
      if (next != null) {
        return { id: id, axis: axis, ratio: fraction, a: next, b: second, isAutomatic: automatic };
      }
    }
    {
      const next = replacingNode(second, target, transform);
      if (next != null) {
        return { id: id, axis: axis, ratio: fraction, a: first, b: next, isAutomatic: automatic };
      }
    }
    return null;
  }
}
export function remappingPanes(layout:Tree,ids:Map<string,string>,uuid:()=>string):Tree|null {
  if (!("axis" in layout)) {
    const id = layout.id;
    return (ids.get(id) == null ? null : {id:ids.get(id)!});
  } else {
    const axis = layout.axis;
    const fraction = layout.ratio;
    const first = layout.a;
    const second = layout.b;
    const automatic = layout.isAutomatic;
    const a = remappingPanes(first, ids, uuid);
    if (a == null) return null;
    const b = remappingPanes(second, ids, uuid);
    if (b == null) return null;
    return { id: uuid(), axis: axis, ratio: fraction, a: a, b: b, isAutomatic: automatic };
  }
}
function nodeIDs(layout:Tree):string[] {
  if (!("axis" in layout)) {
    const id = layout.id;
    return [id];
  } else {
    const id = layout.id;
    const first = layout.a;
    const second = layout.b;
    return [id].concat(nodeIDs(first), nodeIDs(second));
  }
}
function equalLayout(a:Tree|null,b:Tree):boolean {
  return !!a && a.id===b.id && ("axis" in a ? "axis" in b && a.axis===b.axis && a.ratio===b.ratio && a.isAutomatic===b.isAutomatic && equalLayout(a.a,b.a) && equalLayout(a.b,b.b) : !("axis" in b));
}
export function restoring(layout:Tree,target:string,previous:Tree,page:PaneID,splitID:string):Tree|null {
  if (!(!(paneIDs(layout).includes(target)))) return null;
  if (equalLayout(removing(previous, target),layout)) {
    return previous;
  }
  if (!("axis" in previous)) return null;
  const axis = previous.axis;
  const fraction = previous.ratio;
  const first = previous.a;
  const second = previous.b;
  const automatic = previous.isAutomatic;
  const wasFirst = paneIDs(first).includes(target);
  if (!((wasFirst || paneIDs(second).includes(target)))) return null;
  {
    const nested = restoring(layout, target, (wasFirst ? first : second), page, splitID);
    if (nested != null) {
      return nested;
    }
  }
  const sibling = (wasFirst ? second : first);
  for (const anchor of nodeIDs(sibling)) {
    {
      const restored = replacingNode(layout, anchor, (current) => ({ id: splitID, axis: axis, ratio: fraction, a: (wasFirst ? page : current), b: (wasFirst ? current : page), isAutomatic: automatic }));
      if (restored != null) {
        return restored;
      }
    }
  }
  return null;
}
function ids(node: Tree): string[] {
  if (!("axis" in node)) {
    const id = node.id;
    return [id];
  } else {
    const a = node.a;
    const b = node.b;
    return ids(a).concat(ids(b));
  }
}
const paneIDs = ids;
export function insertingID(layout:Tree,source:string,target:string,edge:Edge,splitID:string):Tree|null {
  if (!(!(paneIDs(layout).includes(source)) && paneIDs(layout).includes(target))) return null;
  return replacingNode(layout, target, (current) => ({ id: splitID, axis: axis(edge), ratio: 0.5, a: (isBefore(edge) ? {id:source} : current), b: (isBefore(edge) ? current : {id:source}) }));
}
export function inserting(layout: Tree, source: Tree, target: string, edge: Edge, splitID: string): Tree | null {
  if (!(paneIDs(layout).includes(target) && isDisjoint(new Set(paneIDs(layout)), paneIDs(source)))) return null;
  return replacingNode(layout, target, (current) => ({ id: splitID, axis: axis(edge), ratio: 0.5, a: (isBefore(edge) ? source : current), b: (isBefore(edge) ? current : source) }));
}
export function joinRoot(destination: {layout:Tree}, source: {layout:Tree}, edge: Edge, splitID: string): Tree {
  return { id: splitID, axis: axis(edge), ratio: 0.5, a: (isBefore(edge) ? source.layout : destination.layout), b: (isBefore(edge) ? destination.layout : source.layout) };
}
type Region = {paneIDs:string[], frame:Rect};
export function overflowPlacement(layout: Tree, panes: {id:string;frame:Rect}[], viewport: Size) {
  function clippedPaneIDs(viewport: Size): string[] {
    return panes.filter(($0) => { const frame = intersection($0.frame, { x: 0, y: 0, ...viewport }); return ((frame.x === Infinity) || frame.width < 339.5 || frame.height < 239.5); }).map(p => p.id);
  }
  function overflowRegions(): Region[] {
    const hidden = new Set(clippedPaneIDs(viewport));
    const visible = { x: 0, y: 0, ...viewport };
    function regions(node: Tree): Region[] {
      const members = ids(node);
      if (members.every(id => hidden.has(id))) {
        const bounds = panes.filter(($0) => (members.includes($0.id))).reduce(($0, $1) => (union($0, $1.frame)), nullRect);
        return [{ paneIDs: members, frame: intersection(bounds, visible) }];
      }
      if ("axis" in node) {
        const a = node.a;
        const b = node.b;
        return regions(a).concat(regions(b));
      }
      return [];
    }
    const all = regions(layout);
    const result = all.filter(($0) => ((!(($0.frame.x === Infinity)) && !(emptyRect($0.frame)))));
    const offscreen = all.filter(($0) => ((($0.frame.x === Infinity) || emptyRect($0.frame)))).flatMap(p => p.paneIDs);
    if (!((!offscreen.length)) && !((!result.length))) {
      result[(result.length - 1)].paneIDs.push(...offscreen);
    }
    return result;
  }
  return {clipped:clippedPaneIDs(viewport), regions:overflowRegions()};
}
