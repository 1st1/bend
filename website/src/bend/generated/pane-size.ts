// Generated from BrowseCore/PaneGeometry.swift by npm run layout:generate.
import type { Tree } from "../workspace";

export const gap = 6;
export function minimumSize(layout: Tree): { width: number; height: number } {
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
