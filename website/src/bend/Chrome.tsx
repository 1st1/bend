import { useDrag, useResizeDrag } from "../macos/drag";
import { revealRow } from "../macos/scrollList";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  Move,
  PanelLeft,
  LayoutGrid,
  Clock3,
  Sparkles,
  Maximize2,
  Minimize2,
  RotateCw,
  Search,
  X,
} from "lucide-react";
import { trackPane } from "./paneTracking";
import { useTabTracking, type TabDragSurface } from "./tabTracking";
import { SlidingPanel } from "./Motion";
import {SiteMenu,TabMenu} from "./Menus";
import {IconButton,WindowLights} from "../macos/Controls";
import { PageContent } from "./Pages";
import { matchParts } from "./searchMatch";
import { ScrollRail } from "../macos/ScrollRail";
import { documentFor } from "./catalog";
import {
  focused,
  favoriteTarget,
  reorder,
  leaves,
  tabTitle,
  tabPinned,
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
function paneDragImage(pane: HTMLElement, title: string) {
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
  return card;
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
function PinGlyph({ filled }: { filled: boolean }) {
  return (
    <svg className="pin-glyph" viewBox="0 0 16 22" aria-hidden="true">
      <path
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeLinejoin="round"
        d="M2.5 1h11c.8 0 1.1 1 .5 1.6L11 5.5v3.2l3.2 3.1c.55.55.8 1.15.8 2V15H1v-1.2c0-.85.25-1.45.8-2L5 8.7V5.5L2 2.6C1.4 2 1.7 1 2.5 1Z"
      />
      <path
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        d="M8 15v5.5"
      />
    </svg>
  );
}
export function TabRow({
  tab,
  selected = false,
  option = false,
  onSelect,
  onClose,
  onPin,
  onPreview,
}: {
  tab: Tab;
  selected?: boolean;
  option?: boolean;
  onSelect?: () => void;
  onClose?: () => void;
  onPin?: () => void;
  onPreview?: (el: HTMLElement | null) => void;
}) {
  const count = leaves(tab.tree).length;
  return (
    <div
      className={
        "tabrow " +
        (selected ? "selected" : "") +
        (tabPinned(tab) ? " pinned" : "")
      }
      data-tab-id={tab.id}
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
        title={tabPinned(tab) ? "Unpin tab" : "Close tab (Alt-click to pin)"}
        aria-label={
          tabPinned(tab) ? "Unpin tab" : option ? "Pin tab" : "Close tab"
        }
        onClick={(e) => (tabPinned(tab) || e.altKey ? onPin?.() : onClose?.())}
      >
        {tabPinned(tab) || option ? (
          <PinGlyph filled={tabPinned(tab)} />
        ) : (
          <X />
        )}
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
  preview,
}: {
  urls: string[];
  active?: string;
  select?: (u: string) => void;
  move?: (from: string, to: string) => void;
  remove?: (u: string) => void;
  preview?: (url: string, el: HTMLElement | null) => void;
}) {
  const drag = useDrag();
  const [lift, setLift] = useState<{
    source: string;
    target: string;
    x: number;
    y: number;
    width: number;
  } | null>(null);
  const { source = "", target = "" } = lift ?? {};
  const order = source && target ? reorder(urls, source, target) : urls;
  const destination = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>(".favorite-slot")
      ?.dataset.url ?? "";
  const glyph = (u: string) =>
    (u.startsWith("bend:") ? u.slice(7) : new URL(u).host)[0].toUpperCase();
  return (
    <div
      className="favorite-grid"
      data-moving={!!source}
      aria-label="Favorites"
    >
      {urls.map((u, index) => {
        const d = documentFor(u);
        return (
          <div className="favorite-slot" key={u} data-url={u}>
            <button
              data-source={source === u}
              style={
                {
                  "--col": (order.indexOf(u) % 3) - (index % 3),
                  "--row":
                    Math.floor(order.indexOf(u) / 3) - Math.floor(index / 3),
                } as React.CSSProperties
              }
              className={active === u ? "chosen" : ""}
              title={d.title}
              aria-pressed={active === u}
              onMouseEnter={(e) => preview?.(u, e.currentTarget)}
              onMouseLeave={() => preview?.(u, null)}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return;
                preview?.(u, null);
                if (!move) return;
                const el = e.currentTarget,
                  tile = el.getBoundingClientRect(),
                  grid = el.closest(".favorite-grid")!.getBoundingClientRect(),
                  startX = e.clientX,
                  startY = e.clientY;
                let lifted = false;
                drag(e, {
                  threshold: 5,
                  onMove: ({ x, y }) => {
                    lifted = true;
                    setLift({
                      source: u,
                      target: destination(x, y),
                      width: tile.width,
                      x: tile.left - grid.left + x - startX,
                      y: tile.top - grid.top + y - startY,
                    });
                  },
                  onEnd: (ev, canceled) => {
                    const dest = destination(ev.clientX, ev.clientY);
                    if (!canceled && lifted && dest) move(u, dest);
                    setLift(null);
                  },
                });
              }}
              aria-label={"Favorite: " + d.title}
              onClick={(e) => (e.altKey ? remove?.(u) : select?.(u))}
            >
              {glyph(u)}
            </button>
          </div>
        );
      })}
      {lift && (
        <button
          className={"favorite-lift " + (active === source ? "chosen" : "")}
          aria-hidden="true"
          inert
          style={{ left: lift.x, top: lift.y, width: lift.width }}
        >
          {glyph(source)}
        </button>
      )}
    </div>
  );
}
export function ResultRow({
  query = "",
  title,
  detail,
  icon,
  selected = false,
  badge,
  onHover,
  onClick,
}: {
  query?: string;
  title: string;
  detail: string;
  icon?: ReactNode;
  selected?: boolean;
  badge?: string;
  onHover?: () => void;
  onClick?: () => void;
}) {
  const marked = (s: string) =>
    query
      ? matchParts(s, query).map((p, i) =>
          p.hit ? <mark key={i}>{p.text}</mark> : p.text,
        )
      : s;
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
        <strong>{marked(title)}</strong>
        <small>{marked(detail)}</small>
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
    const list = ref.current, row = list?.querySelector("[aria-selected=true]");
    if (list && row) revealRow(list, row);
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
              query={type === "recent" || v.id === "entered" ? "" : query}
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
  const drag = useResizeDrag();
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
          const r = e.currentTarget.parentElement!.getBoundingClientRect();
          drag(e, {
            onMove: ({ x, y }) =>
              resize(
                tree.id,
                Math.max(
                  0.05,
                  Math.min(
                    0.95,
                    ((horizontal ? x - r.left : y - r.top) - 3) /
                      ((horizontal ? r.width : r.height) - 6),
                  ),
                ),
              ),
            onEnd: (_, canceled) => {
              if (canceled) resize(tree.id, tree.ratio);
            },
          });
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
  option,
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
  option: boolean;
  active: boolean;
  only: boolean;
  zoomed: boolean;
  toggleZoom: () => void;
  hostsControls: boolean;
  send: Send;
  openAddress: () => void;
  children: ReactNode;
}) {
  const d = documentFor(urlOf(pane)),
    title = paneTitle(d.url);
  const [reload, setReload] = useState(0);
  return (
    <section data-continuous-corners=""
      className={
        "pane " +
        (active ? "active " : "") +
        (d.kind === "native" ? "builtin" : "web-pane")
      }
      onFocusCapture={() => send({ type: "focus", id: pane.id })}
      onWheel={(e) => e.stopPropagation()}
      onPointerDown={() => send({ type: "focus", id: pane.id })}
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
          title="Drag to move this pane; click to open location"
          aria-label={"Address for " + title}
          onPointerDown={(e) => {
            const el = e.currentTarget.closest<HTMLElement>(".pane")!;
            trackPane(e, pane.id, title, send, () => paneDragImage(el, title));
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
          <SiteMenu key={d.url} url={d.url} host={d.host} send={send} />
          {!only && (
            <IconButton
              name={zoomed ? "Restore split layout" : "Maximize pane"}
              onClick={toggleZoom}
            >
              {zoomed ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
          )}
          <button
            className="chrome-button pane-pin-close"
            aria-label={
              pane.pinned ? "Unpin pane" : option ? "Pin pane" : "Close pane"
            }
            title={
              pane.pinned ? "Unpin pane" : "Close pane · Option-click to pin"
            }
            onClick={(e) =>
              send({
                type: pane.pinned || e.altKey ? "pinPane" : "closePane",
                id: pane.id,
              })
            }
          >
            {pane.pinned || option ? (
              <PinGlyph filled={!!pane.pinned} />
            ) : (
              <X />
            )}
          </button>
        </div>
      </header>
      <div className="page-body" key={reload}>
        {children}
      </div>
      {d.kind !== "native" && d.kind !== "external" && (
        <ScrollRail contentKey={`${d.url}:${reload}`} />
      )}
    </section>
  );
}
export function Sidebar({
  replay,
  option,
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
  replay: React.RefObject<TabDragSurface | null>;
  small: boolean;
  option: boolean;
  floating?: boolean;
  onEnter?: () => void;
  onLeave?: () => void;
}) {
  const active = s.tabs.find((t) => t.id === s.active)!;
  const targets = s.favorites.map((url) => ({
    url,
    target: favoriteTarget(s, url),
  }));
  const rows = s.tabs.filter(
    (t) =>
      !targets.some(
        ({ url, target }) =>
          target?.tab.id === t.id && s.favoritePanes[url] === target.pane.id,
      ),
  );
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );
  const menuTab = rows.find((t) => t.id === menu?.id);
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
  useTabTracking(list, s, send, previewTab, cancel, replay);
  const hover = (tab: Tab | undefined, el: HTMLElement | null) => {
    if (preview) warm.current = performance.now() + 1500;
    cancel();
    if (
      menu ||
      !tab ||
      !el ||
      el.closest(".browser[data-drag-kind],[data-moving=true]")
    )
      return;
    const y =
      el.getBoundingClientRect().top -
      el.closest(".sidebar")!.getBoundingClientRect().top;
    timer.current = setTimeout(
      () => setPreview({ tab, y }),
      performance.now() < warm.current ? 0 : 1000,
    );
  };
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
      onPointerDownCapture={cancel}
      onWheel={cancel}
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
        active={
          s.favorites.find((u) => s.favoritePanes[u] === active.focus) ??
          targets.find(({ target }) => target?.pane.id === active.focus)?.url
        }
        preview={(url, el) =>
          hover(targets.find((f) => f.url === url)?.target?.tab, el)
        }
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
          {rows.map((tab) => (
            <div
              data-tab-slot={tab.id}
              data-focus={tab.focus}
              key={tab.id}
              onContextMenu={(e) => {
                e.preventDefault();
                cancel();
                setMenu({ id: tab.id, x: e.clientX, y: e.clientY });
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "ContextMenu" ||
                  (e.shiftKey && e.key === "F10")
                ) {
                  e.preventDefault();
                  cancel();
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({ id: tab.id, x: r.left + 10, y: r.bottom });
                }
              }}
            >
              <TabRow
                tab={tab}
                option={option}
                selected={tab.id === s.active}
                onSelect={() => {
                  cancel();
                  select(tab.id);
                }}
                onClose={() => send({ type: "closeTab", id: tab.id })}
                onPin={() => send({ type: "pin", id: tab.id })}
                onPreview={(el) => hover(tab, el)}
              />
            </div>
          ))}
        </div>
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
      {children}
      {menu && menuTab && (
        <TabMenu
          at={menu}
          tab={menuTab}
          rows={rows}
          s={s}
          send={send}
          close={() => setMenu(null)}
        />
      )}
      {preview && (
        <div
          className="tab-preview frost"
          inert
          aria-hidden="true"
          style={{ top: `clamp(0px,${preview.y}px,100% - 212px)` }}
        >
          <div className="preview-viewport">
            <SplitTree
              tree={preview.tab.tree}
              resize={() => {}}
              render={(p) => (
                <div className={"preview-page " + documentFor(urlOf(p)).kind}>
                  <PageContent
                    preview
                    doc={documentFor(urlOf(p))}
                    go={() => {}}
                    mediaVisible={false}
                    borrowed={false}
                    play={() => {}}
                    restore={() => {}}
                    history={s.visited}
                  />
                  <small>{paneTitle(urlOf(p))}</small>
                </div>
              )}
            />
          </div>
        </div>
      )}
    </aside>
  );
}
