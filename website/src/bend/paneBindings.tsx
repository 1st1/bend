import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, RotateCw, Undo2, X } from "lucide-react";

const symbols = {
  "chevron.left": ChevronLeft, "chevron.right": ChevronRight,
  "arrow.clockwise": RotateCw, xmark: X, "arrow.uturn.backward": Undo2,
  "arrow.down.right.and.arrow.up.left": Minimize2, "arrow.up.left.and.arrow.down.right": Maximize2,
};
export function PaneSymbol({name}: {name: keyof typeof symbols}) {
  const Icon = symbols[name];
  return <Icon />;
}
export type PaneBindings = {
  focused:boolean; hovered:boolean; pinned:boolean;
  back: boolean; forward: boolean; start: boolean; loading: boolean; zoomed: boolean;
  pageCount: number; returnAddress?: string; permissions: ReactNode; pinClose: ReactNode;
  act: (action: "focus" | "back" | "forward" | "reload" | "stop" | "zoom" | "returnPinned") => void;
};
