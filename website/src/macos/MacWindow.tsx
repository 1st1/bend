import { useDrag } from "./drag";
import { WindowFrame } from "./WindowFrame";
import { useRef } from "react";
import type { ComponentProps, RefObject } from "react";

// The app decides which chrome is draggable; the window owns capture and motion.
export function MacWindow({
  shell,
  canDrag, onWindowMove,
  children,
  ...surface
}: ComponentProps<"div"> & {
  shell: RefObject<HTMLDivElement | null>;
  onWindowMove?:(translate:string)=>void;
  canDrag(target: Element): boolean;
}) {
  const drag = useDrag();
  const externalPosition=useRef("0px 0px");
  return (
    <div
      className="window-seat"
      onPointerDown={(e) => {
        const target = e.target as Element,
          seat = e.currentTarget;
        if (!e.isPrimary || e.button !== 0 || !canDrag(target)) return;
        const [x, y] = (onWindowMove ? externalPosition.current : getComputedStyle(seat).translate).split(" ")
          .map(parseFloat);
        const startX = onWindowMove ? e.screenX : e.clientX,
          startY = onWindowMove ? e.screenY : e.clientY,
          before = onWindowMove ? externalPosition.current : seat.style.translate;
        const move=(position:string)=>{if(onWindowMove){externalPosition.current=position;onWindowMove(position)}else seat.style.translate=position};
        drag(e, {
          onMove: (event) => {
            const cx=onWindowMove ? event.screenX : event.clientX, cy=onWindowMove ? event.screenY : event.clientY;
            move(`${cx - startX + (x || 0)}px ${cy - startY + (y || 0)}px`);
          },
          onEnd: (_, canceled) => {
            if (canceled) move(before);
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
