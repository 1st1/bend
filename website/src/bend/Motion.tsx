import {
  Component,
  createRef,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
type Mode = "dock" | "float";

// The panel keeps its final width throughout the gesture. Animating its outer
// margin frees space for the pane canvas without rewrapping sidebar text.
export function SlidingPanel({
  side,
  mode,
  context,
  children,
}: {
  side: "sidebar" | "chat" | "controls";
  mode: Mode | null;
  context: string;
  children: (mode: Mode) => ReactNode;
}) {
  const [retained, retain] = useState(mode);
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef({ mode, context });
  const running = useRef<Animation | null>(null);
  const current = mode ?? (last.current.context === context ? retained : null);
  useLayoutEffect(() => {
    const prev = last.current;
    last.current = { mode, context };
    const node = ref.current;
    if (mode) retain(mode);
    if (!node || prev.context !== context || reduced() || !node.animate) {
      running.current?.cancel();
      running.current = null;
      retain(mode);
      return;
    }
    if (prev.mode === mode) return;
    const prop = side === "chat" ? "marginRight" : "marginLeft";
    const interrupted = running.current;
    const css = getComputedStyle(node);
    const start = interrupted
      ? { [prop]: css[prop], opacity: css.opacity }
      : undefined;
    interrupted?.cancel();
    const open = { [prop]: "0px", opacity: 1 },
      closed = {
        [prop]: `${-node.getBoundingClientRect().width}px`,
        opacity: 0,
      };
    const a = node.animate(
      [start ?? (mode ? closed : open), mode ? open : closed],
      {
        duration: current === "float" ? 180 : 200,
        easing: "ease-in-out",
        fill: "both",
      },
    );
    running.current = a;
    a.onfinish = () => {
      if (running.current === a) {
        running.current = null;
        // On exit, keep the final negative margin until React removes the
        // slot. Cancelling here first gives the canvas its old width for a frame.
        if (mode) a.cancel();
        retain(mode);
      }
    };
  }, [mode, context, current, side]);
  useLayoutEffect(
    () => () => {
      running.current?.cancel();
    },
    [],
  );
  return current ? (
    <div
      className={`panel-slot ${side}-slot ${current}`}
      ref={ref}
      inert={!mode}
      aria-hidden={!mode || undefined}
    >
      {children(current)}
    </div>
  ) : null;
}

// Layout animations and native overflow policy use pre-camera CSS pixels.
// SplitTree positions every leaf in the same canvas coordinate system.
export const paneFrame=(el:HTMLElement)=>({x:el.offsetLeft,y:el.offsetTop,width:el.offsetWidth,height:el.offsetHeight});
type LayoutProps = { identity: string; topology: string; children: ReactNode };
// Snapshot before React commits a split-tree edit. Only structural edits
// animate: focus, tab selection, scrolling and pointer-driven resizing do not.
export class PaneMotion extends Component<LayoutProps> {
  root = createRef<HTMLDivElement>();
  panes() {
    return Array.from(
      this.root.current?.querySelectorAll<HTMLElement>(
        ".tree-leaf[data-pane]",
      ) ?? [],
    );
  }
  getSnapshotBeforeUpdate(prev: LayoutProps) {
    if (
      prev.identity !== this.props.identity ||
      prev.topology === this.props.topology ||
      reduced()
    )
      return null;
    return new Map(
      this.panes().map((el) => [el.dataset.pane, paneFrame(el)]),
    );
  }
  componentDidUpdate(
    _prev: LayoutProps,
    _state: unknown,
    old: Map<string | undefined, ReturnType<typeof paneFrame>> | null,
  ) {
    if (!old) return;
    for (const el of this.panes()) {
      const before = old.get(el.dataset.pane),
        now = paneFrame(el);
      if (!now.width || !now.height || !el.animate) continue;
      const opts = { duration: 180, easing: "ease-out" };
      if (before) {
        if (
          before.x === now.x &&
          before.y === now.y &&
          before.width === now.width &&
          before.height === now.height
        )
          continue;
        // Animate the live frame rather than scaling the page's text or video.
        el.animate(
          [
            {
              width: `${before.width}px`,
              height: `${before.height}px`,
              translate: `${before.x - now.x}px ${before.y - now.y}px`,
            },
            {
              width: `${now.width}px`,
              height: `${now.height}px`,
              translate: "0 0",
            },
          ],
          opts,
        );
      } else {
        const vertical = el.dataset.insertionAxis === "vertical";
        el.animate(
          [
            {
              clipPath: vertical ? "inset(0 0 100% 0)" : "inset(0 100% 0 0)",
              opacity: 0,
            },
            { clipPath: "inset(0)", opacity: 1 },
          ],
          opts,
        );
      }
    }
  }
  render() {
    return (
      <div ref={this.root} className="canvas-scroll">
        {this.props.children}
      </div>
    );
  }
}
