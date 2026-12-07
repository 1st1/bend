import "./visuals.css";
import type { RefObject } from "react";
import { MousePointer2 } from "lucide-react";
import type { Playback } from "./playback";
export type Point = { x: number; y: number };
const smooth = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u ** 3 * (10 + u * (-15 + 6 * u));
};

export function Cursor({
  pointer,
}: {
  pointer: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={pointer}
      popover="manual"
      className="demo-pointer"
      aria-hidden="true"
    >
      <MousePointer2 />
    </div>
  );
}

export function animateCursor(
  cursor: HTMLElement,
  origin: Point,
  play: Playback,
  move: (p: Point) => void,
) {
  let point = origin,
    raised = false;
  const { signal, reduced } = play;
  let pressed = false;
  const position = (p: Point) => {
    point = p;
    cursor.style.transform = `translate(${p.x}px, ${p.y}px)`;
    move(p);
    // The first drag sample creates a top-layer row. Paint the pointer above it.
    if (pressed && !raised) {
      cursor.hidePopover();
      cursor.showPopover();
      raised = true;
    }
  };
  const nextFrame = () =>
    new Promise<number>((resolve) => requestAnimationFrame(resolve));
  async function reach(to: Point, targetWidth: number, bend: number) {
    const from = point,
      dx = to.x - from.x,
      dy = to.y - from.y,
      distance = Math.hypot(dx, dy),
      // Fitts-style timing, tuned for a legible demo rather than prediction.
      duration =
        170 + (pressed ? 125 : 98) * Math.log2(1 + distance / targetWidth),
      bow = (bend * Math.min(120, distance * 0.32)) / (distance || 1),
      // Two independent Bézier handles: sweep out on pickup, then take a
      // shallower approach to the exact target rather than tracing a chord.
      c1 = {
        x: from.x + 0.22 * dx - dy * bow,
        y: from.y + 0.22 * dy + dx * bow,
      },
      c2 = {
        x: to.x - 0.26 * dx - 0.42 * dy * bow,
        y: to.y - 0.26 * dy + 0.42 * dx * bow,
      },
      start = performance.now();
    let t: number;
    do {
      const now = await nextFrame();
      signal.throwIfAborted();
      t = reduced ? 1 : Math.min(1, (now - start) / duration);
      // Overlap the primary reach and its small final correction. Both
      // finish at rest, with no pause or jitter between the two movements.
      const f = 0.94 * smooth(t / 0.86) + 0.06 * smooth((t - 0.58) / 0.42);
      const u = 1 - f;
      position({
        x:
          u ** 3 * from.x +
          3 * u * u * f * c1.x +
          3 * u * f * f * c2.x +
          f ** 3 * to.x,
        y:
          u ** 3 * from.y +
          3 * u * u * f * c1.y +
          3 * u * f * f * c2.y +
          f ** 3 * to.y,
      });
    } while (t < 1);
  }
  play.signal.addEventListener(
    "abort",
    () => {
      if (cursor.matches(":popover-open")) cursor.hidePopover();
      delete cursor.dataset.pressed;
    },
    { once: true },
  );
  return {
    reach,
    show() {
      position(origin);
      cursor.showPopover();
    },
    press() {
      pressed = true;
      cursor.dataset.pressed = "";
    },
    release() {
      pressed = false;
      delete cursor.dataset.pressed;
    },
  };
}
