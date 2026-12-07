import { useRef, useState, type RefObject } from "react";
import { Cursor, animateCursor, type Point } from "../showcase/Cursor";
import { usePlayback } from "../showcase/playback";
import type { TabDragSurface, TabGesture } from "../bend/tabTracking";

const actions = {
  right: "Split vertically",
  bottom: "Split horizontally",
  join: "Join tabs",
} as const;
type Demo = keyof typeof actions;
// Each replay uses actual row bounds, the live hover timer and the same drop
// resolver as a hand drag. Only the cursor's itinerary is scripted.
export function TilingDemos({
  replay,
  prepare,
  done,
}: {
  replay: RefObject<TabDragSurface | null>;
  prepare: () => void;
  done: () => void;
}) {
  const pointer = useRef<HTMLDivElement>(null);
  const playback = usePlayback();
  const [message, announce] = useState("");
  function play(demo: Demo, origin: Point) {
    return playback(async (clock) => {
      let gesture: TabGesture | undefined, destination: HTMLElement | undefined;
      const cursor = animateCursor(pointer.current!, origin, clock, (p) =>
        gesture?.move(p.x, p.y, destination),
      );
      const { wait: pause, signal } = clock;
      let complete = false;
      signal.addEventListener(
        "abort",
        () => {
          gesture?.end(true);
          if (!complete) announce("Demo stopped");
        },
        { once: true },
      );
      announce("Preparing sample tabs");
      prepare();
      await pause(250);
      const surface = replay.current;
      if (!surface) return;
      const rows = surface.rows();
      const source = rows[rows.length - 1],
        target = rows[rows.length - 2];
      if (!source || !target) return;
      surface.reveal(source);
      const grip = (el: HTMLElement, fraction: number) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width * fraction, y: r.top + r.height / 2 };
      };
      const from = grip(source, 0.38),
        to = grip(target, 0.5);
      cursor.show();
      announce("Pick up the sample tab");
      await cursor.reach(from, source.offsetHeight, 0.8);
      gesture = surface.begin(source, from.x, from.y);
      cursor.press();
      await pause(105);
      await cursor.reach(to, target.offsetHeight * 0.6, 0.65);
      announce("Hold over the destination tab");
      await pause(650);
      if (demo !== "join") {
        const area = surface.paneTarget();
        if (!area) return;
        destination = area.element;
        const pane = destination.getBoundingClientRect(),
          { left, right, bottom } = area;
        const centerX = (left + right) / 2;
        // On mobile the drawer covers the left part of the pane. Center the
        // bottom drop in the still-visible band that resolves to bottom, not right.
        const bottomStart =
          pane.top +
          pane.height *
            (0.5 + Math.abs((centerX - pane.left) / pane.width - 0.5));
        announce(
          demo === "right"
            ? "Drop in the right half"
            : "Drop in the bottom half",
        );
        await cursor.reach(
          demo === "right"
            ? {
                x: (Math.max(left, pane.left + pane.width / 2) + right) / 2,
                y: (pane.top + bottom) / 2,
              }
            : { x: centerX, y: (bottomStart + bottom) / 2 },
          22,
          demo === "right" ? -0.65 : -1,
        );
        await pause(350);
      }
      gesture.end();
      gesture = undefined;
      cursor.release();
      complete = true;
      done();
      announce(`${actions[demo]} complete`);
      await pause(200);
    });
  }
  return (
    <>
      {(Object.entries(actions) as [Demo, string][]).map(([kind, label]) => (
        <button
          key={kind}
          title="Show the drag using two sample tabs"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            void play(
              kind,
              e.detail
                ? { x: e.clientX, y: e.clientY }
                : { x: r.left + r.width / 2, y: r.top + r.height / 2 },
            );
          }}
        >
          {label}
        </button>
      ))}
      <Cursor pointer={pointer} />
      <span className="demo-announcement" role="status">
        {message}
      </span>
    </>
  );
}
