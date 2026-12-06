// Generated from BrowseCore/{PaneGeometry,Session}.swift by npm run layout:generate.
import type { Axis, Tree } from "../workspace";

type Size = { width: number; height: number };
type Rect = Size & { x: number; y: number };
export type Divider = { id: string; axis: Axis; frame: Rect; firstLength: number; available: number; minimum: number; maximum: number };
export const gap = 6;
export function minimumSize(layout: Tree): Size {
  if (!("axis" in layout)) {
    return { width: 340, height: 240 };
  } else {
    const axis = layout.axis;
    const a = layout.a;
    const b = layout.b;
    const first = minimumSize(a);
    const second = minimumSize(b);
    return (axis === "horizontal" ? { width: (first.width + second.width + gap), height: Math.max(first.height, second.height) } : { width: Math.max(first.width, second.width), height: (first.height + second.height + gap) });
  }
}
function usesAutomaticSizing(layout: Tree): boolean {
  if (!("axis" in layout)) return false;
  const fraction = layout.ratio;
  const automatic = layout.isAutomatic;
  return (automatic ?? ((fraction === 0.5)));
}
function automaticUnits(layout: Tree, axis: Axis): number {
  if (!("axis" in layout)) return 1;
  const direction = layout.axis;
  const first = layout.a;
  const second = layout.b;
  if (!((direction === axis))) return 1;
  if (!(usesAutomaticSizing(layout))) return 1;
  return (automaticUnits(first, axis) + automaticUnits(second, axis));
}
export function fixingSizes(layout: Tree, target: string, value: number, fractions: ReadonlyMap<string,number>): Tree {
  if (!("axis" in layout)) {
    return layout;
  } else {
    const id = layout.id;
    const axis = layout.axis;
    const fraction = layout.ratio;
    const first = layout.a;
    const second = layout.b;
    const units = automaticUnits(first, axis);
    const automaticFraction = (units / (units + automaticUnits(second, axis)));
    const retained = (usesAutomaticSizing(layout) ? ((fractions.get(id) ?? automaticFraction)) : fraction);
    return { id: id, axis: axis, ratio: (id === target ? Math.min(0.85, Math.max(0.15, value)) : retained), a: fixingSizes(first, target, value, fractions), b: fixingSizes(second, target, value, fractions), isAutomatic: false };
  }
}
export function fraction({minimum, maximum, available}: Divider, length: number): number {
  return (Math.min(Math.max(minimum, length), maximum) / available);
}
export function paneGeometry(layout: Tree, viewport: Size) {
  const panes: { id: string; frame: Rect; insertionAxis: Axis }[] = [], dividers: Divider[] = [];
  let size: Size;
  function place(layout: Tree, rect: Rect, insertionAxis: Axis) {
    if (!("axis" in layout)) {
      const id = layout.id;
      panes.push({ id: id, frame: rect, insertionAxis: insertionAxis });
    } else {
      const id = layout.id;
      const axis = layout.axis;
      const fraction = layout.ratio;
      const first = layout.a;
      const second = layout.b;
      const horizontal = (axis === "horizontal");
      const a = minimumSize(first);
      const b = minimumSize(second);
      const available = Math.max(1, (((horizontal ? rect.width : rect.height)) - gap));
      const minimum = (horizontal ? a.width : a.height);
      const maximum = Math.max(minimum, (available - ((horizontal ? b.width : b.height))));
      const firstUnits = automaticUnits(first, axis);
      const secondUnits = automaticUnits(second, axis);
      const paneSpace = (available - gap * ((firstUnits + secondUnits - 2)));
      const automaticLength = (paneSpace * firstUnits / ((firstUnits + secondUnits)) + gap * ((firstUnits - 1)));
      const desired = (usesAutomaticSizing(layout) ? automaticLength : available * fraction);
      const length = Math.min(Math.max(minimum, desired), maximum);
      const firstRect = { ...rect };
      const secondRect = { ...rect };
      const dividerRect = { ...rect };
      if (horizontal) {
        (firstRect.width = length);
        (dividerRect.x += length);
        (dividerRect.width = gap);
        (secondRect.x += length + gap);
        (secondRect.width = available - length);
      } else {
        (firstRect.height = length);
        (dividerRect.y += length);
        (dividerRect.height = gap);
        (secondRect.y += length + gap);
        (secondRect.height = available - length);
      }
      dividers.push({ id: id, axis: axis, frame: dividerRect, firstLength: length, available: available, minimum: minimum, maximum: maximum });
      place(first, firstRect, insertionAxis);
      place(second, secondRect, axis);
    }
  }
  const minimum = minimumSize(layout);
  (size = { width: Math.max(minimum.width, viewport.width), height: Math.max(minimum.height, viewport.height) });
  place(layout, { x: 0, y: 0, ...size }, "horizontal");
  return {size, panes, dividers};
}
