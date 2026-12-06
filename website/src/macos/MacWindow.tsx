import { useDrag } from "./drag";
import { WindowFrame } from "./WindowFrame";
import type { ComponentProps, RefObject } from "react";

// The app decides which chrome is draggable; the window owns capture and motion.
export function MacWindow({
  shell,
  canDrag,
  children,
  ...surface
}: ComponentProps<"div"> & {
  shell: RefObject<HTMLDivElement | null>;
  canDrag(target: Element): boolean;
}) {
  const drag = useDrag();
  return (
    <div
      className="window-seat"
      onPointerDown={(e) => {
        const target = e.target as Element,
          seat = e.currentTarget;
        if (!e.isPrimary || e.button !== 0 || !canDrag(target)) return;
        const [x, y] = getComputedStyle(seat)
          .translate.split(" ")
          .map(parseFloat);
        const startX = e.clientX,
          startY = e.clientY,
          before = seat.style.translate;
        drag(e, {
          onMove: ({ x: cx, y: cy }) => {
            seat.style.translate = `${cx - startX + (x || 0)}px ${cy - startY + (y || 0)}px`;
          },
          onEnd: (_, canceled) => {
            if (canceled) seat.style.translate = before;
          },
        });
      }}
    >
      <div
        {...surface}
        ref={shell}
        data-macos-window=""
        data-continuous-corners=""
        role="region"
        tabIndex={0}
        onBlur={() => {
          delete shell.current?.dataset.initialFocus;
        }}
        onPointerDown={(e) => {
          if (
            !shell.current?.contains(document.activeElement) &&
            !(e.target as Element).closest("button,input,textarea,a")
          )
            shell.current?.focus({ preventScroll: true });
        }}
      >
        {children}
      </div>
      <WindowFrame />
    </div>
  );
}
