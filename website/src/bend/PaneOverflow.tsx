import { useLayoutEffect, useRef, useState } from "react";
import { overflowPlacement } from "./generated/pane-ops";
import type { Tree } from "./workspace";

type Region = {
  ids: string[];
  left: number;
  top: number;
  width: number;
  height: number;
};
export function PaneOverflow({
  tree,
  separate,
  canSeparate,
}: {
  tree: Tree;
  separate: (ids: string[]) => void;
  canSeparate: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [regions, setRegions] = useState<Region[]>([]);
  useLayoutEffect(() => {
    const canvas = ref.current!.parentElement!;
    const panes = new Map(
      Array.from(
        canvas.querySelectorAll<HTMLElement>(".tree-leaf[data-pane]"),
        (el) => [el.dataset.pane!, el],
      ),
    );
    function measure() {
      const v = canvas.getBoundingClientRect();
      const placements = Array.from(panes, ([id,el]) => {
        const r = el.getBoundingClientRect();
        return {id,frame:{x:r.left-v.left,y:r.top-v.top,width:r.width,height:r.height}};
      });
      const mobileSingle = panes.size === 1 && matchMedia("(max-width:760px)").matches;
      const result = mobileSingle ? {clipped:[], regions:[]} : overflowPlacement(tree,placements,{width:v.width,height:v.height});
      for (const [id,el] of panes) {
        const hide = result.clipped.includes(id);
        el.toggleAttribute("data-clipped", hide);
        el.inert = hide;
      }
      const regions: Region[] = result.regions.map(({paneIDs:ids,frame:r}) =>
        ({ids,left:r.x,top:r.y,width:r.width,height:r.height}));
      // A fully offscreen group still needs a reachable button on the web.
      if (!regions.length && result.clipped.length) regions.push({ids:result.clipped,
        left:0,top:Math.max(0,v.height-48),width:v.width,height:48});
      setRegions((old) => (!old.length && !regions.length ? old : regions));
    }
    const ro = new ResizeObserver(measure);
    ro.observe(canvas);
    panes.forEach((el) => ro.observe(el));
    measure();
    return () => {
      ro.disconnect();
      panes.forEach((el) => {
        el.inert = false;
        el.removeAttribute("data-clipped");
      });
    };
  }, [tree]);
  return (
    <div ref={ref}>
      {regions.map(({ ids, ...style }) => (
        <div key={ids[0]} className="pane-overflow" style={style}>
          <span>
            {ids.length === 1
              ? "1 pane doesn’t fit."
              : `${ids.length} panes don’t fit.`}{" "}
            {canSeparate ? (
              <button onClick={() => separate(ids)}>
                Open in separate tabs
              </button>
            ) : (
              "Widen the window to show it."
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
