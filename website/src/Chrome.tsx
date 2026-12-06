import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type DragEvent,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  Move,
  PanelLeft,
  Pin,
  LayoutGrid,
  Clock3,
  Sparkles,
  Maximize2,
  Minimize2,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { paneEdge, useTabTracking } from "./tabTracking";
import { SlidingPanel } from "./Motion";
import { ScrollRail } from "./ScrollRail";
import { documentFor } from "./catalog";
import {
  focused,
  reorder,
  leaves,
  tabTitle,
  paneTitle,
  urlOf,
  type Axis,
  type Leaf,
  type Tree,
  type Tab,
  type Workspace,
  type Action,
} from "./workspace";
export type Send = (a: Action) => void;
export type Cargo = { type: "pane" | "favorite"; id: string };
export function drag(e: DragEvent, cargo: Cargo) {
  e.dataTransfer.setData("application/x-bend", JSON.stringify(cargo));
  e.dataTransfer.effectAllowed = "move";
  const shell = e.currentTarget.closest<HTMLElement>(".browser");
  if (shell) {
    shell.dataset.dragKind = cargo.type;
    shell.dataset.dragId = cargo.id;
  }
}

function paneDragImage(e: DragEvent, title: string) {
  const pane = e.currentTarget.closest<HTMLElement>(".pane");
  if (!pane) return;
  const box = pane.getBoundingClientRect();
  const scale = Math.min(232 / box.width, 206 / box.height);
  const card = document.createElement("div");
  card.className = "pane-drag-card";
  card.setAttribute("aria-hidden", "true");
  card.inert = true;
  card.style.width = `${box.width * scale + 8}px`;
  card.style.height = `${box.height * scale + 34}px`;
  const heading = document.createElement("strong");
  heading.textContent = title;
  const miniature = pane.cloneNode(true) as HTMLElement;
  // Never mount a second player or browsing context to take a drag snapshot.
  for (const media of miniature.querySelectorAll("video,iframe")) {
    const body =
      media.tagName === "IFRAME" &&
      pane.querySelector("iframe")?.contentDocument?.body;
    if (body) media.replaceWith(body.cloneNode(true));
    else media.remove();
  }
  miniature.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  Object.assign(miniature.style, {
    position: "absolute",
    left: "4px",
    top: "30px",
    width: `${box.width}px`,
    height: `${box.height}px`,
    transformOrigin: "top left",
    transform: `scale(${scale})`,
  });
  card.append(heading, miniature);
  pane.append(card);
  e.dataTransfer.setDragImage(card, 10, 10);
  requestAnimationFrame(() => card.remove());
}

function WindowLights() {
  return (
    <span className="lights" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}
export function cargo(e: DragEvent): Cargo | null {
  try {
    const d = JSON.parse(e.dataTransfer.getData("application/x-bend"));
    return ["pane", "favorite"].includes(d.type) && typeof d.id === "string"
      ? d
      : null;
  } catch {
    return null;
  }
}
export function IconButton({
  name,
  onClick,
  children,
  disabled = false,
}: {
  name: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      className="chrome-button"
      title={name}
      aria-label={name}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function PageIcon({ url }: { url: string }) {
  const Icon =
    url === "bend://history"
      ? Clock3
      : url === "bend://log"
        ? Sparkles
        : url.startsWith("bend:")
          ? LayoutGrid
          : Globe;
  return <Icon size={14} />;
}
function TabSiteGlyph({ url }: { url: string }) {
  if (url.startsWith("bend:")) return <PageIcon url={url} />;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <ellipse cx="12" cy="12" rx="5.1" ry="9.5" />
      <path d="M12 2.5v19M2.5 12h19M4.4 6.5q7.6 3 15.2 0M4.4 17.5q7.6-3 15.2 0" />
    </svg>
  );
}
export function TabRow({
  tab,
  selected = false,
  onSelect,
  onClose,
  onPin,
  onDrop,
  onPreview,
}: {
  tab: Tab;
  selected?: boolean;
  onSelect?: () => void;
  onClose?: () => void;
  onPin?: () => void;
  onDrop?: (e: DragEvent) => void;
  onPreview?: (el: HTMLElement | null) => void;
}) {
  const count = leaves(tab.tree).length;
  return (
    <div
      className={
        "tabrow " + (selected ? "selected" : "") + (tab.pinned ? " pinned" : "")
      }
      data-tab-id={tab.id}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      onMouseEnter={(e) => onPreview?.(e.currentTarget)}
      onMouseLeave={() => onPreview?.(null)}
    >
      <button
        className="tab-select"
        onClick={(e) => (e.altKey ? onPin?.() : onSelect?.())}
        aria-current={selected ? "page" : undefined}
      >
        <span
          key={count > 1 ? tab.focus : "single"}
          className={"tab-icon " + (count > 1 ? "stacked" : "")}
        >
          {count > 1 && (
            <span className="back-icon">
              <TabSiteGlyph
                url={urlOf(leaves(tab.tree).find((p) => p.id !== tab.focus)!)}
              />
            </span>
          )}
          <TabSiteGlyph url={urlOf(focused(tab))} />
        </span>
        <span>{tabTitle(tab)}</span>
        {count > 1 && <small>{count}</small>}
      </button>
      <button
        className="tab-close"
        title={tab.pinned ? "Unpin tab" : "Close tab (Alt-click to pin)"}
        aria-label={tab.pinned ? "Unpin tab" : "Close tab"}
        onClick={(e) => (tab.pinned || e.altKey ? onPin?.() : onClose?.())}
      >
        {tab.pinned ? <Pin /> : <X />}
      </button>
    </div>
  );
}
export function Favorites({
  urls,
  active = "",
  select,
  move,
  remove,
}: {
  urls: string[];
  active?: string;
  select?: (u: string) => void;
  move?: (from: string, to: string) => void;
  remove?: (u: string) => void;
}) {
  const [source, setSource] = useState(""),
    [target, setTarget] = useState("");
  const order = source && target ? reorder(urls, source, target) : urls;
  const clear = () => {
    setSource("");
    setTarget("");
  };
  return (
    <div
      className="favorite-grid"
      data-moving={!!source}
      aria-label="Favorites"
      onDragEnd={clear}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setTarget("");
      }}
    >
      {urls.map((u, index) => {
        const d = documentFor(u),
          label = (
            u.startsWith("bend:") ? u.slice(7) : new URL(u).host
          )[0].toUpperCase();
        return (
          <div
            className="favorite-slot"
            key={u}
            onDragOver={(e) => {
              if (source) {
                e.preventDefault();
                setTarget(u);
              }
            }}
            onDrop={(e) => {
              const c = cargo(e);
              if (c?.type === "favorite") {
                e.preventDefault();
                move?.(c.id, u);
                clear();
              }
            }}
          >
            <button
              draggable
              data-source={source === u}
              style={
                {
                  "--col": (order.indexOf(u) % 3) - (index % 3),
                  "--row":
                    Math.floor(order.indexOf(u) / 3) - Math.floor(index / 3),
                } as React.CSSProperties
              }
              className={active === u ? "chosen" : ""}
              title={d.title + " — Alt-click to remove"}
              aria-label={"Favorite: " + d.title}
              onClick={(e) => (e.altKey ? remove?.(u) : select?.(u))}
              onDragStart={(e) => {
                drag(e, { type: "favorite", id: u });
                setSource(u);
              }}
            >
              {label}
            </button>
          </div>
        );
      })}
    </div>
  );
}
export function ResultRow({
  title,
  detail,
  icon,
  selected = false,
  badge,
  onHover,
  onClick,
}: {
  title: string;
  detail: string;
  icon?: ReactNode;
  selected?: boolean;
  badge?: string;
  onHover?: () => void;
  onClick?: () => void;
}) {
  return (
    <button
      role="option"
      aria-selected={selected}
      className={"result-row " + (selected ? "current" : "")}
      onPointerMove={onHover}
      onClick={onClick}
    >
      <span className="result-icon">{icon ?? <Globe />}</span>
      <span className="result-copy">
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      {badge && <kbd>{badge}</kbd>}
    </button>
  );
}
export type Item = {
  id: string;
  title: string;
  detail: string;
  icon?: ReactNode;
  badge?: string;
  run: () => void;
};
export function Palette({
  type,
  items,
  query,
  setQuery,
  index,
  setIndex,
  close,
}: {
  type: "address" | "commands" | "recent";
  items: Item[];
  query: string;
  setQuery: (q: string) => void;
  index: number;
  setIndex: (i: number) => void;
  close: () => void;
}) {
  const [placement, setPlacement] = useState<React.CSSProperties>({});
  useLayoutEffect(() => {
    const host = ref.current?.closest(".browser"),
      pane = host?.querySelector(".pane.active"),
      canvas = host?.querySelector(".canvas-scroll");
    if (!host || !pane || !canvas) return;
    const measure = () => {
      const h = host.getBoundingClientRect(),
        p = pane.getBoundingClientRect(),
        c = canvas.getBoundingClientRect();
      const left = Math.max(c.left, p.left),
        right = Math.min(c.right, p.right),
        top = Math.max(c.top, p.top),
        bottom = Math.min(c.bottom, p.bottom);
      const width = Math.min(
          480,
          Math.max(280, right - left - 32),
          h.width - 32,
        ),
        x = Math.min(
          Math.max((left + right - width) / 2 - h.left, 16),
          h.width - width - 16,
        ),
        y = Math.round(top + (bottom - top) / 5 - h.top);
      setPlacement({
        position: "absolute",
        left: Math.round(x),
        top: y,
        width,
        maxHeight: Math.max(100, h.height - y - 16),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    ro.observe(pane);
    canvas.addEventListener("scroll", measure);
    return () => {
      ro.disconnect();
      canvas.removeEventListener("scroll", measure);
    };
  }, []);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [index]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    const panel = ref.current?.parentElement;
    ((panel?.querySelector("input") ?? panel) as HTMLElement)?.focus({
      preventScroll: true,
    });
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div
      className="palette-veil"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className={"palette frost " + type}
        style={placement}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={
          type === "address"
            ? "Open location"
            : type === "commands"
              ? "Command palette"
              : "Recent tabs"
        }
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setIndex(
              (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                Math.max(1, items.length),
            );
          } else if (e.key === "Enter") {
            e.preventDefault();
            items[index]?.run();
          } else if (e.key === "Tab" && !e.ctrlKey) {
            e.preventDefault();
            setIndex((index + 1) % Math.max(1, items.length));
          }
        }}
      >
        {type !== "recent" && (
          <label className="palette-input">
            <Search />
            <input
              aria-label={
                type === "address" ? "Address or search" : "Filter commands"
              }
              placeholder={
                type === "address"
                  ? "Search or enter address"
                  : "Search actions"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}
        <div className="results" role="listbox" ref={ref}>
          {items.map((v, i) => (
            <ResultRow
              key={v.id}
              {...v}
              selected={i === index}
              onHover={() => setIndex(i)}
              onClick={v.run}
            />
          ))}
          {!items.length && <p>No matching commands</p>}
        </div>
        {type !== "recent" && (
          <footer>
            <span>
              Navigate <kbd>↑↓</kbd>
            </span>
            <span>
              Dismiss <kbd>esc</kbd>
            </span>
            <span>
              Open <kbd>↩</kbd>
            </span>
          </footer>
        )}
      </section>
    </div>
  );
}
export function SplitTree({
  tree,
  render,
  resize,
}: {
  tree: Tree;
  render: (p: Leaf) => ReactNode;
  resize: (id: string, r: number) => void;
}) {
  if (!("axis" in tree))
    return (
      <div className="tree-leaf" data-pane={tree.id}>
        {render(tree)}
      </div>
    );
  const horizontal = tree.axis === "horizontal";
  function min(t: Tree, axis: Axis): number {
    return "axis" in t
      ? t.axis === axis
        ? min(t.a, axis) + 6 + min(t.b, axis)
        : Math.max(min(t.a, axis), min(t.b, axis))
      : axis === "horizontal"
        ? 340
        : 240;
  }
  const columns = `clamp(${min(tree.a, tree.axis)}px, calc(${100 * tree.ratio}% - ${6 * tree.ratio}px), calc(100% - ${min(tree.b, tree.axis) + 6}px)) 6px minmax(${min(tree.b, tree.axis)}px,1fr)`;
  return (
    <div
      className={"split " + tree.axis}
      style={{
        [horizontal ? "gridTemplateColumns" : "gridTemplateRows"]: columns,
        minWidth: min(tree, "horizontal"),
        minHeight: min(tree, "vertical"),
      }}
    >
      <SplitTree tree={tree.a} render={render} resize={resize} />
      <div
        className="divider"
        role="separator"
        tabIndex={0}
        aria-label="Resize panes"
        aria-valuenow={Math.round(tree.ratio * 100)}
        aria-orientation={horizontal ? "vertical" : "horizontal"}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          e.preventDefault();
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const r = e.currentTarget.parentElement!.getBoundingClientRect();
          resize(
            tree.id,
            Math.max(
              0.05,
              Math.min(
                0.95,
                ((horizontal ? e.clientX - r.left : e.clientY - r.top) - 3) /
                  ((horizontal ? r.width : r.height) - 6),
              ),
            ),
          );
        }}
        onKeyDown={(e) => {
          if (
            ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].includes(e.key)
          ) {
            e.preventDefault();
            resize(
              tree.id,
              Math.max(
                0.05,
                Math.min(
                  0.95,
                  tree.ratio +
                    (["ArrowLeft", "ArrowUp"].includes(e.key) ? -0.05 : 0.05),
                ),
              ),
            );
          }
        }}
      />
      <SplitTree tree={tree.b} render={render} resize={resize} />
    </div>
  );
}
export function Pane({
  pane,
  active,
  only,
  zoomed,
  toggleZoom,
  hostsControls,
  send,
  openAddress,
  children,
}: {
  pane: Leaf;
  active: boolean;
  only: boolean;
  zoomed: boolean;
  toggleZoom: () => void;
  hostsControls: boolean;
  send: Send;
  openAddress: () => void;
  children: ReactNode;
}) {
  const [zone, setZone] = useState<"top" | "bottom" | "left" | "right" | null>(
    null,
  );
  const d = documentFor(urlOf(pane)),
    title = paneTitle(d.url);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!zone) return;
    const clear = () => setZone(null);
    document.addEventListener("dragend", clear, true);
    document.addEventListener("drop", clear);
    return () => {
      document.removeEventListener("dragend", clear, true);
      document.removeEventListener("drop", clear);
    };
  }, [zone]);
  return (
    <section
      className={
        "pane " +
        (active ? "active " : "") +
        (d.kind === "native" ? "builtin" : "web-pane")
      }
      onFocusCapture={() => send({ type: "focus", id: pane.id })}
      onPointerDown={() => send({ type: "focus", id: pane.id })}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("application/x-bend")) return;
        const source =
          e.currentTarget.closest<HTMLElement>(".browser")?.dataset;
        if (
          zoomed ||
          source?.dragKind !== "pane" ||
          source.dragId === pane.id
        ) {
          setZone(null);
          return;
        }
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect(),
          x = (e.clientX - r.left) / r.width,
          y = (e.clientY - r.top) / r.height;
        setZone(paneEdge(x, y));
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setZone(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        const c = cargo(e);
        if (c?.type === "pane" && zone && c.id !== pane.id)
          send({ type: "movePane", from: c.id, to: pane.id, edge: zone });
        setZone(null);
      }}
    >
      <header className="pane-head">
        <SlidingPanel
          side="controls"
          mode={hostsControls ? "dock" : null}
          context={pane.id}
        >
          {() => (
            <div className="pane-window-controls">
              <WindowLights />
              <IconButton
                name="Show sidebar"
                onClick={() => send({ type: "sidebar" })}
              >
                <PanelLeft />
              </IconButton>
            </div>
          )}
        </SlidingPanel>
        <button
          className="pane-name"
          draggable
          title="Drag to move this pane; click to open location"
          aria-label={"Address for " + title}
          onDragStart={(e) => {
            drag(e, { type: "pane", id: pane.id });
            paneDragImage(e, title);
          }}
          onClick={() => {
            send({ type: "focus", id: pane.id });
            openAddress();
          }}
        >
          <span className="pane-title-icons">
            {d.kind === "native" ? (
              <PageIcon url={d.url} />
            ) : (
              <small className="site-monogram">{d.host[0].toUpperCase()}</small>
            )}
            <Move size={14} />
          </span>
          <span>{title}</span>
        </button>
        <div className="pane-tools">
          <IconButton
            name="Back"
            disabled={!pane.cursor}
            onClick={() => send({ type: "back" })}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            name="Forward"
            disabled={pane.cursor === pane.history.length - 1}
            onClick={() => send({ type: "forward" })}
          >
            <ChevronRight />
          </IconButton>
          <IconButton
            name="Reload page"
            disabled={d.kind === "native"}
            onClick={() => setReload((n) => n + 1)}
          >
            <RotateCw />
          </IconButton>
          <button
            className="site-address"
            aria-label="Open address bar"
            onClick={openAddress}
          >
            <SlidersHorizontal size={12} />
            <span>{d.kind === "native" ? d.url : d.host}</span>
          </button>
          {!only && (
            <IconButton
              name={zoomed ? "Restore split layout" : "Maximize pane"}
              onClick={toggleZoom}
            >
              {zoomed ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
          )}
          <IconButton
            name="Close pane"
            onClick={() => send({ type: "closePane", id: pane.id })}
          >
            <X />
          </IconButton>
        </div>
      </header>
      <div className="page-body" key={reload}>
        {children}
      </div>
      {d.kind !== "native" && <ScrollRail contentKey={`${d.url}:${reload}`} />}
      {zone && <div aria-hidden className={"drop-zone " + zone} />}
    </section>
  );
}
export function Sidebar({
  previewTab,
  s,
  send,
  children,
  select,
  small,
  floating = false,
  onEnter,
  onLeave,
}: {
  s: Workspace;
  send: Send;
  children: ReactNode;
  select: (id: string) => void;
  previewTab: (id: string) => void;
  small: boolean;
  floating?: boolean;
  onEnter?: () => void;
  onLeave?: () => void;
}) {
  const active = s.tabs.find((t) => t.id === s.active)!;
  const list = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ above: 0, below: 0 });
  useLayoutEffect(() => {
    const el = list.current!;
    function measure() {
      const bounds = el.getBoundingClientRect();
      let above = 0,
        below = 0;
      for (const slot of el.children) {
        const r = slot.getBoundingClientRect();
        if (r.bottom <= bounds.top) above++;
        if (r.top >= bounds.bottom) below++;
      }
      setOverflow((old) =>
        old.above === above && old.below === below ? old : { above, below },
      );
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [s.tabs, s.favorites]);
  const [preview, setPreview] = useState<{ tab: Tab; y: number } | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    warm = useRef(0);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPreview(null);
  };
  useTabTracking(list, s, send, previewTab, cancel);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <aside
      className={floating ? "sidebar floating-sidebar" : "sidebar"}
      onPointerEnter={floating ? onEnter : undefined}
      onPointerLeave={floating ? onLeave : undefined}
      aria-label="Tab sidebar"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const c = cargo(e);
        if (c?.type === "pane") send({ type: "detach", id: c.id });
        cancel();
      }}
    >
      <div className="side-head">
        <WindowLights />
        <span className="grow" />
        <IconButton
          name={floating ? "Keep sidebar open" : "Hide sidebar"}
          onClick={() => send({ type: "sidebar" })}
        >
          <PanelLeft />
        </IconButton>
      </div>
      <Favorites
        urls={s.favorites}
        active={urlOf(focused(active))}
        select={(url) => {
          send({ type: "openFavorite", url });
          if (small) send({ type: "sidebar" });
        }}
        remove={(url) => send({ type: "favorite", url })}
        move={(from, to) =>
          send({ type: "reorder", kind: "favorite", from, to })
        }
      />
      <div className="tab-viewport">
        <div
          className="tablist"
          ref={list}
          data-above={overflow.above > 0}
          data-below={overflow.below > 0}
        >
          {s.tabs
            .filter(
              (t) =>
                leaves(t.tree).length !== 1 ||
                !s.favorites.includes(urlOf(focused(t))),
            )
            .map((tab) => (
              <div data-tab-slot={tab.id} key={tab.id}>
                <TabRow
                  tab={tab}
                  selected={tab.id === s.active}
                  onSelect={() => {
                    cancel();
                    select(tab.id);
                  }}
                  onClose={() => send({ type: "closeTab", id: tab.id })}
                  onPin={() => send({ type: "pin", id: tab.id })}
                  onDrop={(e) => {
                    const c = cargo(e);
                    e.stopPropagation();
                    if (c?.type === "pane")
                      send({
                        type: "movePane",
                        from: c.id,
                        to: tab.focus,
                        edge: "right",
                      });
                  }}
                  onPreview={(el) => {
                    if (preview) warm.current = performance.now() + 1500;
                    cancel();
                    if (!el || el.closest(".browser[data-drag-kind]")) return;
                    const y = el.offsetTop;
                    timer.current = setTimeout(
                      () => setPreview({ tab, y }),
                      performance.now() < warm.current ? 0 : 1000,
                    );
                  }}
                />
              </div>
            ))}
        </div>
        <ScrollRail
          sidebar
          contentKey={`${s.tabs.length}:${s.favorites.length}`}
        />
        {(["above", "below"] as const).map(
          (side) =>
            overflow[side] > 0 && (
              <span
                className={`overflow-pill overflow-${side}`}
                key={side}
                aria-label={`${overflow[side]} more ${overflow[side] === 1 ? "tab" : "tabs"} ${side}`}
              >
                {overflow[side]} more {overflow[side] === 1 ? "tab" : "tabs"}
              </span>
            ),
        )}
      </div>
      <div className="grow" />
      {children}
      {preview && (
        <div
          className="tab-preview frost"
          style={{ top: Math.min(preview.y, 320) }}
        >
          <SplitTree
            tree={preview.tab.tree}
            resize={() => {}}
            render={(p) => (
              <div className={"preview-page " + documentFor(urlOf(p)).kind}>
                <small>{documentFor(urlOf(p)).title}</small>
              </div>
            )}
          />
        </div>
      )}
    </aside>
  );
}
