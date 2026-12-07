import {sidebarOverflow,hoverPadding,hoverScale,previewWarmMs,previewDelayMs} from './generated/preview-geometry';
import {previewViewport,sizeDragCard} from './dragPreview';
import {createPortal} from "react-dom";
import {Dialog,DialogContent} from "@ui-sdk/react/dialog";
import {commandArrow,addressArrow} from "./generated/interaction-policy";
import { PinClose, SidebarRow } from "./generated/SidebarRow";
import { PaneTools } from "./generated/BrowserChrome";
import { useDrag } from "../macos/drag";
import { revealRow } from "../macos/scrollList";
import { SplitTree } from "./SplitTree";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Globe,
  Move,
  PanelLeft,
  LayoutGrid,
  Clock3,
  Sparkles,
  Search,
  X,
} from "lucide-react";
import { trackPane } from "./paneTracking";
import { useTabTracking, type TabDragSurface } from "./tabTracking";
import { SlidingPanel } from "./Motion";
import {SiteMenu,TabMenu} from "./Menus";
import {IconButton,WindowLights} from "../macos/Controls";
import { PageContent,paintReadingList } from "./Pages";
import { matchParts } from "./searchMatch";
import { ScrollRail } from "../macos/ScrollRail";
import { documentFor } from "./catalog";
import {
  focused,
  favoriteTarget,
  sidebarTabs,
  reorder,
  leaves,
  tabTitle,
  tabPinned,
  paneTitle,
  urlOf,
  type Leaf,pageIn,focused as focusedPage,
  type Tab,
  type Workspace,
  type Action,
} from "./workspace";
export type Send = (a: Action) => void;
function paneDragImage(pane: HTMLElement, title: string) {
  const box = pane.getBoundingClientRect();
  const card = document.createElement("div");
  card.className = "pane-drag-card";
  card.setAttribute("aria-hidden", "true");
  card.inert = true;
  sizeDragCard(card,box,false);
  const heading = document.createElement("strong");
  heading.textContent = title;
  const miniature = pane.cloneNode(true) as HTMLElement;
  // Never mount a second player or browsing context to take a drag snapshot.
  for (const media of miniature.querySelectorAll("video,iframe")) {
    const still=document.createElement('div');
    if(media.matches('.sample-webview'))paintReadingList(still);
    else if(media.tagName==='VIDEO'){
      const video=pane.querySelector('video'),canvas=document.createElement('canvas');
      if(video?.videoWidth){canvas.width=video.videoWidth;canvas.height=video.videoHeight;canvas.getContext('2d')?.drawImage(video,0,0);canvas.style.width='100%';still.append(canvas)}
    }else{still.className='nativepage';still.textContent=URL.parse(media.getAttribute('src')??'')?.host??title}
    media.replaceWith(still);
  }
  miniature.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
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
function pinCloseGlyph(symbol: "pin.fill" | "pin" | "xmark") {
  return symbol === "xmark" ? <X /> : <PinGlyph filled={symbol === "pin.fill"} />;
}
export function TabRow({
  tab, sidebarWidth,
  selected = false,
  option = false,
  onSelect,
  onClose,
  onPin,
  onPreview,
}: {
  tab: Tab;
  sidebarWidth: number;
  selected?: boolean;
  option?: boolean;
  onSelect?: () => void;
  onClose?: () => void;
  onPin?: () => void;
  onPreview?: (el: HTMLElement | null) => void;
}) {
  const panes = tab.pages, count = panes.length, pinned = tabPinned(tab);
  const icon = (
    <span key={count > 1 ? tab.focusedPane : "single"} className={"tab-icon " + (count > 1 ? "stacked" : "")} aria-hidden="true">
      {count > 1 && <span className="back-icon"><TabSiteGlyph url={urlOf(panes.find(p => p.id !== tab.focusedPane)!)} /></span>}
      <TabSiteGlyph url={urlOf(focused(tab))} />
    </span>
  );
  return <SidebarRow id={tab.id} selected={selected} pinned={pinned} count={count} width={sidebarWidth}
    title={tabTitle(tab)} icon={icon} select={() => onSelect?.()} togglePin={() => onPin?.()} onPreview={onPreview}
    pinClose={<PinClose tab pinned={pinned} option={option} glyph={pinCloseGlyph}
      setPinned={value => { if (value !== pinned) onPin?.(); }} close={() => onClose?.()} />} />;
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
  disabled,
  onClick,
}: {
  query?: string;
  title: string;
  detail: string;
  icon?: ReactNode;
  selected?: boolean;
  badge?: string;
  disabled?: boolean;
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
      disabled={disabled}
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
  addressText?:string;
  id: string;
  title: string;
  detail: string;
  icon?: ReactNode;
  badge?: string;
  run: () => void;
  disabled?: boolean;
};
export function Palette({
  type,
  items,
  query,
  setQuery,
  completion,
  index,
  setIndex,
  close,
}: {
  type: "address" | "commands" | "recent";
  items: Item[];
  query: string;
  setQuery: (q: string, allowAutofill:boolean) => void;
  completion?: string | null;
  index: number;
  setIndex: (i: number) => void;
  close: (escape?:boolean) => void;
}) {
  const [arrowText,setArrowText]=useState<string|null>(null);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (arrowText===null && completion) input.current?.setSelectionRange(query.length,completion.length);
  }, [query,completion,arrowText]);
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
  return (
    <Dialog defaultOpen modal="trap-focus" onOpenChange={(open,detail)=>{if(!open)close(detail.reason==='escape-key')}}>
      <div className="palette-veil">
      <DialogContent inline initialFocus={()=>input.current??ref.current?.parentElement} render={<section/>}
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
          if (e.key === "ArrowDown" || e.key === "ArrowUp" || (e.key === "Tab" && !e.ctrlKey)) {
            e.preventDefault();
            const step = e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey) ? -1 : 1;
            if(type==='address'){
              const next=addressArrow(items,index,step);
              setArrowText(items[next]?.addressText??query);setIndex(next);
            } else if(type==='commands')setIndex(commandArrow(items,index,step));
            else if(items.length)setIndex((index+step+items.length)%items.length);

          } else if (e.key === "Enter") {
            e.preventDefault();
            const chosen=items[index]??(type==='address'?items.find(i=>i.id==='entered'):undefined);
            if(!chosen?.disabled)chosen?.run();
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
              ref={input}
              value={arrowText ?? completion ?? query}
              onChange={(e) => {
                setArrowText(null);
                const el=e.currentTarget, edit=e.nativeEvent as InputEvent;
                setQuery(el.value,!edit.isComposing && !edit.inputType?.startsWith("delete") &&
                  el.selectionStart===el.value.length && el.selectionEnd===el.value.length);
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
      </DialogContent>
    </div></Dialog>
  );
}
export function Pane({
  option,
  pane,
  active,
  pageCount,
  zoomed,
  toggleZoom,
  hostsControls,canBack,canForward,returnAddress,dropPane,session,
  send,
  openAddress,
  children,
}: {
  pane: Leaf;
  option: boolean;
  active: boolean;
  pageCount: number;
  zoomed: boolean;
  toggleZoom: () => void;
  dropPane:(frame:HTMLIFrameElement,point:{x:number;y:number},owner:string,id:string)=>void;
  session:()=>Workspace;
  hostsControls: boolean;canBack:boolean;canForward:boolean;returnAddress:string|null;
  send: Send;
  openAddress: () => void;
  children: ReactNode;
}) {
  const d = documentFor(urlOf(pane)),
    title = paneTitle(d.url);
  const [hovered,setHovered]=useState(false);
  const [reload, setReload] = useState(0);
  return (
    <section data-continuous-corners="" data-zoomed={zoomed || undefined}
      className={
        "pane " +
        (active ? "active " : "") +
        (d.kind === "native" ? "builtin" : "web-pane")
      }
      onPointerEnter={e=>{if(e.pointerType!=='touch')setHovered(true)}} onPointerLeave={()=>setHovered(false)}
      onFocusCapture={() => send({ type: "focus", id: pane.id })}
      onWheel={(e) => e.stopPropagation()}
      onPointerDown={e => {if(e.button===0)send({ type: "focus", id: pane.id })}}
    >
      <header className="pane-head">
        <span className="glass-ridge" aria-hidden="true"/>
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
            trackPane(e, pane.id, title, send, () => paneDragImage(el, title),session,dropPane);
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
        <PaneTools focused={active} hovered={hovered} pinned={pane.isPinned} back={canBack} forward={canForward}
          start={d.kind === "native"} loading={false} zoomed={zoomed} pageCount={pageCount}
          returnAddress={returnAddress ?? undefined}
          act={action => {
            switch (action) {
              case "focus": return send({type: "focus", id: pane.id});
              case "back": case "forward": return send({type: action});
              case "reload": return setReload(n => n + 1);
              case "zoom": return toggleZoom();
              case "returnPinned": return send({type:action,id:pane.id});
              case "stop": return; // Embedded documents expose no WebKit loading controller.
            }
          }}
          permissions={<SiteMenu key={d.url} url={d.url} host={d.host} send={send} />}
          pinClose={<PinClose tab={false} pinned={pane.isPinned} option={option} glyph={pinCloseGlyph}
            setPinned={value => { if (value !== pane.isPinned) send({type:"pinPane",id:pane.id}); }}
            close={() => send({type:"closePane",id:pane.id})} />}
        />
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
  editorToggle,replay,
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
  editorToggle: ReactNode;
  select: (id: string) => void;
  previewTab: (id: string,clearZoom?:boolean) => void;
  replay: React.RefObject<TabDragSurface | null>;
  small: boolean;
  option: boolean;
  floating?: boolean;
  onEnter?: () => void;
  onLeave?: () => void;
}) {
  const active = s.workspaces[0].tabs.find((t) => t.id === s.selectedTab)!;
  const targets = s.favorites.map(({id:url}) => ({
    url,
    target: favoriteTarget(s, url),
  }));
  const rows = sidebarTabs(s);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );
  const menuTab = rows.find((t) => t.id === menu?.id);
  const list = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ above: 0, below: 0 });
  useLayoutEffect(() => {
    const el = list.current!;
    function measure() {
      const style=getComputedStyle(el);
      const {above,below}=sidebarOverflow(el.scrollTop,el.clientHeight,el.childElementCount,parseFloat(style.paddingTop),
        parseFloat(style.getPropertyValue('--bend-sidebar-tab-height')),parseFloat(style.rowGap));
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
  }, [s.workspaces[0].tabs, s.favorites]);
  const [preview, setPreview] = useState<{ tab: Tab; y: number; viewport:{width:number;height:number} } | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    warm = useRef(0);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPreview(null);
  };
  const [dragThumb,setDragThumb]=useState<{tab:Tab;host:HTMLElement}|null>(null);
  useTabTracking(list, s, send, previewTab, cancel, replay,setDragThumb);
  const hover = (tab: Tab | undefined, el: HTMLElement | null) => {
    if (preview) warm.current = performance.now() + previewWarmMs;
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
      () => setPreview({ tab, y, viewport:previewViewport(el.closest<HTMLElement>(".browser")!) }),
      performance.now() < warm.current ? 0 : previewDelayMs,
    );
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const scale=preview?hoverScale(preview.viewport):0;
  const height=preview?preview.viewport.height*scale+2*hoverPadding:0;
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
        {editorToggle}
        <IconButton
          name={floating ? "Keep sidebar open" : "Hide sidebar"}
          onClick={() => send({ type: "sidebar" })}
        >
          <PanelLeft />
        </IconButton>
      </div>
      <Favorites
        urls={s.favorites.map(f=>f.id)}
        active={
          s.favorites.find(f=>f.id===focusedPage(active).favoriteID)?.id ??
          targets.find(({ target }) => target?.pane.id === active.focusedPane)?.url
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
              data-focus={tab.focusedPane}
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
              <TabRow sidebarWidth={s.sidebarWidth}
                tab={tab}
                option={option}
                selected={tab.id === s.selectedTab}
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
      {dragThumb && createPortal(<TabMiniature tab={dragThumb.tab} history={s.history}/>,dragThumb.host)}
      {preview && (
        <div
          className="tab-preview frost"
          inert
          aria-hidden="true"
          style={{ top: `clamp(0px,${preview.y}px,100% - ${height}px)`, width:preview.viewport.width*scale+2*hoverPadding,height,padding:hoverPadding,
            '--thumb-width':`${preview.viewport.width}px`,'--thumb-height':`${preview.viewport.height}px`,'--thumb-scale':scale } as React.CSSProperties}
        >
          <TabMiniature tab={preview.tab} history={s.history}/>
        </div>
      )}
    </aside>
  );
}

function TabMiniature({tab,history}:{tab:Tab;history:Workspace["history"]}){return (
          <div className="preview-viewport">
            <SplitTree
              tree={tab.layout}
              resize={() => {}}
              render={(id) => {const p=pageIn(tab,id);return (
                <div className={"preview-page " + documentFor(urlOf(p)).kind}>
                  <PageContent
                    preview
                    doc={documentFor(urlOf(p))}
                    go={() => {}}
                    mediaVisible={false}
                    borrowed={false}
                    play={() => {}}
                    restore={() => {}}
                    history={history}
                  />
                  <small>{paneTitle(urlOf(p))}</small>
                </div>
              )}}
            />
          </div>
)}
