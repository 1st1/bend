import { useLayoutEffect, useRef, useState } from "react";
import { leaves, type Tree } from "./workspace";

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
      const v = canvas.getBoundingClientRect(),
        hidden = new Set<string>(),
        regions: Region[] = [],
        offscreen: string[] = [];
      for (const [id, el] of panes) {
        const r = el.getBoundingClientRect(),
          mobileSingle =
            panes.size === 1 && matchMedia("(max-width:760px)").matches;
        const hide =
          !mobileSingle &&
          (Math.min(v.right, r.right) - Math.max(v.left, r.left) < 339.5 ||
            Math.min(v.bottom, r.bottom) - Math.max(v.top, r.top) < 239.5);
        if (hide) hidden.add(id);
        el.toggleAttribute("data-clipped", hide);
        el.inert = hide;
      }
      function visit(node: Tree) {
        const ids = leaves(node).map((p) => p.id);
        if (ids.every((id) => hidden.has(id))) {
          const bounds = ids.map((id) =>
            panes.get(id)!.getBoundingClientRect(),
          );
          const x = Math.max(v.left, Math.min(...bounds.map((r) => r.left))),
            y = Math.max(v.top, Math.min(...bounds.map((r) => r.top)));
          const width =
              Math.min(v.right, Math.max(...bounds.map((r) => r.right))) - x,
            height =
              Math.min(v.bottom, Math.max(...bounds.map((r) => r.bottom))) - y;
          if (width > 0 && height > 0)
            regions.push({
              ids,
              left: x - v.left,
              top: y - v.top,
              width,
              height,
            });
          else offscreen.push(...ids);
        } else if ("axis" in node) {
          visit(node.a);
          visit(node.b);
        }
      }
      visit(tree);
      if (offscreen.length) {
        if (regions.length) regions[regions.length - 1].ids.push(...offscreen);
        else
          regions.push({
            ids: offscreen,
            left: 0,
            top: Math.max(0, v.height - 48),
            width: v.width,
            height: 48,
          });
      }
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
