import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useResizeDrag } from "../macos/drag";
import { fixingSizes, fraction, paneGeometry, type Divider } from "./generated/pane-layout";
import { leaves, type Leaf, type Tree } from "./workspace";

type Frame = { x: number; y: number; width: number; height: number };
const style = ({x, y, width, height}: Frame) => ({left:x, top:y, width, height});

export function SplitTree({tree, render, resize}: {
  tree: Tree; render(pane: Leaf): ReactNode; resize(base: Tree, next: Tree): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({width:0, height:0});
  useLayoutEffect(() => {
    const el = host.current!;
    const measure = (width: number, height: number) =>
      setViewport(old => old.width === width && old.height === height ? old : {width,height});
    measure(el.clientWidth, el.clientHeight);
    const observer = new ResizeObserver(([{contentRect:r}]) => measure(r.width, r.height));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const drag = useResizeDrag();
  // Keep the session intact until release. Escape (including after a 50/50
  // preview) restores both the old frames and the old automatic-sizing intent.
  const [preview, setPreview] = useState<{base:Tree; next:Tree} | null>(null);
  const layout = preview?.base === tree ? preview.next : tree;
  const geometry = useMemo(() => paneGeometry(layout, viewport), [layout, viewport]);
  const pages = useMemo(() => new Map(leaves(layout).map(p => [p.id,p])), [layout]);
  const fractions = useMemo(() => new Map(geometry.dividers.map(d => [d.id, d.firstLength/d.available])), [geometry]);
  function changed(d: Divider, length: number, started = false) {
    const ratio = fraction(d, length);
    if (!started && Math.abs(ratio*d.available - d.firstLength) <= .001) return tree;
    return fixingSizes(tree, d.id, ratio, fractions);
  }
  return <div className={"pane-layout" + ("axis" in layout ? ` split ${layout.axis}` : "")} ref={host}>
    {geometry.panes.map(({id,frame,insertionAxis}) => (
      <div className="tree-leaf" data-pane={id} data-insertion-axis={insertionAxis} key={id}
        style={geometry.panes.length === 1 ? {inset:0} : style(frame)}>
        {render(pages.get(id)!)}
      </div>
    ))}
    {geometry.dividers.map(d => {
      const horizontal = d.axis === "horizontal";
      return <div className="divider" key={d.id} role="separator" tabIndex={0}
        aria-label="Resize panes" aria-orientation={horizontal ? "vertical" : "horizontal"}
        aria-valuenow={Math.round(100*d.firstLength/d.available)} style={style(d.frame)}
        onPointerDown={e => {
          const start = horizontal ? e.clientX : e.clientY;
          let next = tree;
          drag(e, {onMove: ({x,y}) => {
            next = changed(d, d.firstLength + (horizontal ? x : y) - start, next !== tree);
            if (next !== tree) setPreview({base:tree, next});
          }, onEnd: (_, canceled) => {
            setPreview(null);
            if (!canceled && next !== tree) resize(tree,next);
          }});
        }}
        onKeyDown={e => {
          if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          const step = ["ArrowLeft","ArrowUp"].includes(e.key) ? -.05 : .05;
          const next = changed(d, d.firstLength + step*d.available);
          if (next !== tree) resize(tree, next);
        }}/>;
    })}
  </div>;
}
