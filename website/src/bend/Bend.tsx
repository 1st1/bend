import "./app.css";
import { ResizeStrip } from "../macos/ResizeStrip";
import { useWindowFocus } from "../macos/useWindowFocus";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  ArrowUp,
  SquarePen,
  ArrowUpRight,
  ExternalLink,
  Globe,
  Layers,
  MessageCircle,
  PanelLeft,
  Pin,
  Plus,
  RectangleVertical,
  Search,
  SquareSplitHorizontal,
  Star,
  X,
  ChevronLeft, ChevronRight, Copy, Clock, Command, Settings, Printer, Hammer, Sparkles, RotateCw, Undo2,
} from "lucide-react";
import { atlas, docs, documentFor, film, resolve } from "./catalog";
import {
  activeTab,
  favoriteTarget,
  focused,
  initial,
  leaves,
  recent,
  reducer,
  tabTitle,
  tabPinned,
  urlOf,
  type Chapter,
  type Action,
  type Axis,
  type Tree,
} from "./workspace";
import { Palette, Pane, Sidebar, type Item } from "./Chrome";
import {SplitTree} from "./SplitTree";
import { PageContent } from "./Pages";
import { Player, useFilm } from "./Player";
import { PaneMotion, SlidingPanel } from "./Motion";
import { layoutShape } from "./workspace";
import { PaneOverflow } from "./PaneOverflow";
import { tabActions } from "./Menus";
import native from "./generated/actions.json";
import { fits, fold, addressScore } from "./searchMatch";
import type { TabDragSurface } from "./tabTracking";
import { MacWindow } from "../macos/MacWindow";
// Map native symbol names to the icon set available in the browser.
const symbols: Record<string,typeof Globe> = {
  "bubble.left.and.bubble.right":MessageCircle, "text.bubble":MessageCircle, "text.alignleft":Layers,
  star:Star, "plus.square.on.square":Copy, xmark:X, pin:Pin, "pin.fill":Pin, "arrow.uturn.backward":Undo2,
  "sidebar.left":PanelLeft, gearshape:Settings, "chevron.left":ChevronLeft, "chevron.right":ChevronRight,
  "arrow.clockwise":RotateCw, "doc.on.doc":Copy, printer:Printer, sparkles:Sparkles, clock:Clock,
  "clock.arrow.circlepath":Clock, hammer:Hammer,
};
type Mode = "commands" | "address" | "recent" | null;
export type WorkspaceControls = {
  reset(): void;
  replay: React.RefObject<TabDragSurface | null>;
  chapter: Chapter;
  chatOpen: boolean;
  opaque: boolean;
  open(mode: Mode): void;
  send(action: Action): void;
  ask(text: string): void;
  tour(chapter: Chapter): void;
  toggleOpaque(): void;
  openTabs(urls: string[], revealSidebar?: boolean): void;
  dismissDrawer(): void;
  split(axis: Axis): void;
  typeAddress(value: string): void;
  submitAddress(): void;
};
export default function Bend({
  children,
}: {
  children?: (
    surface: React.ReactNode,
    controls: WorkspaceControls,
  ) => React.ReactNode;
}) {
  const replay = useRef<TabDragSurface | null>(null);
  const [chapter, setChapter] = useState<Chapter>("workspace");
  const [s, dispatch] = useReducer(reducer, "workspace", initial);
  const [mode, setMode] = useState<Mode>(null),
    [q, setQ] = useState(""),
    [index, setIndex] = useState(0),
    [draft, setDraft] = useState("");
  const [providerInfo, setProviderInfo] = useState(false);
  const [option, setOption] = useState(false);
  useEffect(() => {
    const update = (e: KeyboardEvent) => setOption(e.altKey),
      reset = () => setOption(false);
    window.addEventListener("keydown", update);
    window.addEventListener("keyup", update);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", update);
      window.removeEventListener("keyup", update);
      window.removeEventListener("blur", reset);
    };
  }, []);
  const [opaque, setOpaque] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const windowKey = useWindowFocus(shell);
  const movie = useFilm();
  const [small, setSmall] = useState(
      () => matchMedia("(max-width: 760px)").matches,
    ),
    [drawer, setDrawer] = useState(false);
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelDismiss = () => {
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = null;
  };
  const dismissPeek = () => {
    cancelDismiss();
    peekTimer.current = setTimeout(() => setPeek(false), 180);
  };
  useEffect(() => {
    if (s.sidebar || small || !windowKey) setPeek(false);
    return cancelDismiss;
  }, [s.sidebar, small, windowKey]);
  useEffect(() => {
    const mq = matchMedia("(max-width: 760px)");
    const cb = () => setSmall(mq.matches);
    mq.addEventListener("change", cb);
    return () => mq.removeEventListener("change", cb);
  }, []);
  const t = activeTab(s),
    p = focused(t),
    url = urlOf(p),
    favorite = s.favorites.find((u) => s.favoritePanes[u] === p.id);
  const [zoom, setZoom] = useState<string | null>(null);
  const zoomed = zoom === p.id && leaves(t.tree).length > 1;

  const send: typeof dispatch = (a: Action) => {
    if (a.type === "closePane" || a.type === "closeTab") {
      const tab =
        a.type === "closePane" ? t : s.tabs.find((tab) => tab.id === a.id);
      if (
        tab &&
        (a.type === "closeTab"
          ? tabPinned(tab)
          : leaves(tab.tree).find((p) => p.id === a.id)?.pinned)
      ) {
        const pin = shell.current?.querySelector<SVGElement>(
          `[data-tab-id="${CSS.escape(tab.id)}"] .tab-close svg`,
        );
        const fade = matchMedia("(prefers-reduced-motion: reduce)").matches;
        pin?.getAnimations().forEach((a) => a.cancel());
        pin?.animate?.(
          fade
            ? [
                { opacity: 1 },
                { opacity: 0.5, offset: 12 / 34 },
                { opacity: 1 },
              ]
            : [
                { transform: "scale(1)" },
                { transform: "scale(1.65)", offset: 12 / 34 },
                { transform: "scale(1)" },
              ],
          { duration: 340, easing: "ease-in-out" },
        );
        return;
      }
    }
    if (a.type === "sidebar") {
      setPeek(false);
      shell.current?.focus({ preventScroll: true });
    }
    if (a.type === "sidebar" && small) {
      setDrawer((v) => !v);
      return;
    }
    dispatch(a);
  };
  function close() {
    setMode(null);
  }
  function open(m: Mode) {
    close();
    setDrawer(false);
    setQ("");
    setIndex(0);
    setMode(m);
  }
  function showTab(id: string) {
    dispatch({ type: "select", id });
    if (small) setDrawer(false);
  }
  function tour(c: Chapter) {
    close();
    setZoom(null);
    movie.el.pause();
    movie.seek(0);
    dispatch({ type: "reset", chapter: c });
    setDrawer(small && c === "media");
    setDraft("");
    setChapter(c);
    if (c === "keys") open("commands");
  }
  const run = (a: Action) => () => {
    send(a);
    close();
  };
  const recentTabs = recent(s);
  const tabRows = s.tabs.filter(tab => !leaves(tab.tree).some(pane => Object.values(s.favoritePanes).includes(pane.id)));
  const tabBindings = tabActions(t, tabRows, s, send);
  const commandRuns: Record<string, (() => void) | undefined> = Object.fromEntries(tabBindings.map(item => [item.id,item.run]));
  Object.assign(commandRuns, {
    chat: () => { if (!t.chat) send({type:"chat"}); },
    sidebar: () => send({type:"sidebar"}),
    pinPane: () => send({type:"pinPane",id:p.id}),
    back: p.cursor > 0 ? () => send({type:"back"}) : undefined,
    forward: p.cursor+1 < p.history.length ? () => send({type:"forward"}) : undefined,
    changelog: () => send({type:"navigate",url:"bend://log"}),
    history: () => send({type:"navigate",url:"bend://history"}),
    "chat-history": () => send({type:"navigate",url:"bend://chats"}),
    copyPageURL: navigator.clipboard ? () => void navigator.clipboard.writeText(url).catch(()=>{}) : undefined,
  });
  const variant: Record<string,boolean> = {close:tabPinned(t), pinTab:tabPinned(t), pinPane:!!p.pinned, favorite:!!favorite, sidebar:!s.sidebar};
  const commands: Item[] = (mode === "commands" ? native.commands : []).map(row => {
    const perform = commandRuns[row.id], Icon = symbols[row.icon] ?? Command;
    return {...row, ...(variant[row.id] ? native.variants[row.id as keyof typeof native.variants] : {}),
      icon: <Icon/>, disabled:!perform, run: () => { if (perform) { perform(); close(); } }};
  });
  // The playground also exposes these real main-menu actions through its palette.
  const main: Record<string, () => void> = {openLocation:()=>open("address"), newTab:run({type:"new",url:"bend://start"}),
    splitRight:run({type:"split",axis:"horizontal",url:atlas.url}), splitBelow:run({type:"split",axis:"vertical",url:atlas.url})};
  const mainIcons: Record<string,typeof Globe> = {openLocation:Search,newTab:Plus,splitRight:SquareSplitHorizontal,splitBelow:RectangleVertical};
  for (const {id,title,menu} of native.main) if (main[id]) {
    const Icon = mainIcons[id] ?? Command;
    commands.push({id,title,detail:menu,icon:<Icon/>,run:main[id]});
  }
  commands.push({id:"recent",title:"Recent Tabs",detail:"Switch in most-recently-used order",icon:<Layers/>,run:()=>open("recent")},
    {id:"film",title:"Open Screening Room",detail:"Play the demo film in the mini-player",icon:<ArrowUpRight/>,run:run({type:"openFavorite",url:film.url})});
  if (leaves(t.tree).length > 1) commands.push({id:"detach",title:"Move Pane to New Tab",detail:"Separate the focused pane",icon:<ExternalLink/>,run:run({type:"detach",id:p.id})});
  const addressItems: Item[] = mode !== "address" ? [] : [
    ...new Set([...s.visited, ...docs.map((d) => d.url)]),
  ]
    .map((u) => {
      const d = documentFor(u);
      return {
        id: u,
        title: d.title,
        detail: u,
        icon: u.startsWith("bend:") ? <Search /> : <Globe />,
        run: run({ type: "navigate", url: u }),
      };
    })
    .map(item => ({item,score:item.id.startsWith("bend:")
      ? (q.trim().length >= 2 && (fold(item.title).includes(fold(q)) || item.id.startsWith(fold(q)) || item.id.slice("bend://".length).startsWith(fold(q))) ? Number.MAX_SAFE_INTEGER : null)
      : addressScore(q,item.title,item.detail)}))
    .filter(row => row.score !== null).sort((a,b)=>b.score!-a.score!).map(row=>row.item);
  const matchedTitle = addressItems.some((i) => fold(i.title) === fold(q));
  const actionURL = matchedTitle
    ? `https://www.google.com/search?q=${encodeURIComponent(q.trim())}`
    : resolve(q);
  if (q.trim() && !addressItems.some((i) => i.id === actionURL))
    addressItems.push({
      id: "entered",
      title: actionURL.includes("google.com/search?")
        ? `Search for “${q}”`
        : `Visit ${q}`,
      detail: actionURL.includes("google.com/search?")
        ? "Search with Google"
        : "Open address",
      icon: <Search />,
      run: run({ type: "navigate", url: actionURL }),
    });
  const items: Item[] =
    mode === "recent"
      ? recentTabs.map((tab) => ({
          id: tab.id,
          title: tabTitle(tab),
          detail:
            (urlOf(focused(tab)) === "bend://start"
              ? "Start Page"
              : urlOf(focused(tab))) +
            (leaves(tab.tree).length > 1
              ? ` · ${leaves(tab.tree).length} panes`
              : ""),
          badge: s.favorites.some(
            (url) => favoriteTarget(s, url)?.pane.id === tab.focus,
          )
            ? "Favorite"
            : undefined,
          run: () => {
            showTab(tab.id);
            close();
          },
        }))
      : mode === "commands"
        ? commands.filter((i) => fits(q, i.title + " " + i.detail))
        : addressItems;
  const selectedIndex = items[index]?.disabled ? items.findIndex(i=>!i.disabled) : index;
  const selectedResult = useRef(items[selectedIndex]);
  selectedResult.current = items[selectedIndex];
  const splitShortcut = (axis: Axis) =>
    dispatch({ type: "split", axis, url: "bend://start" });
  useEffect(() => {
    const root = shell.current!;
    const dismiss = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        !root.contains(document.activeElement)
      )
        return;
      if (mode) {
        event.preventDefault();
        setMode(null);
      } else setDrawer(false);
    };
    const blur = () => setMode(null);
    window.addEventListener("keydown", dismiss);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", dismiss);
      window.removeEventListener("blur", blur);
    };
  }, [mode]);
  const ask = (text: string) => {
    dispatch({ type: "ask", text });
    setDraft("");
  };
  const lastMessage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (t.chat && lastMessage.current)
      lastMessage.current.scrollTop = lastMessage.current.scrollHeight;
  }, [t.messages, t.chat]);
  const resize = useCallback(
    (base: Tree, next: Tree) => dispatch({ type: "resize", base, next }),
    [],
  );
  const sidebarVisible = small ? drawer : s.sidebar;
  const showMovie = () => {
    dispatch({ type: "play" });
    movie.toggle();
  };
  const surface = (
    <MacWindow
      shell={shell}
      canDrag={(target) =>
        !!target.closest(".sidebar,.pane-head") &&
        !(
          target.matches(".tablist") &&
          target.scrollHeight > target.clientHeight
        ) &&
        !target.closest("button,.pane-tools,.lights,.player,[data-tab-slot]")
      }
      className={`bend-surface browser${opaque ? " opaque" : ""}`}
      data-key={windowKey}
      data-tab={t.id}
      aria-label="Bend demo window"
      style={
        {
          "--sidebar-width": `${s.sidebarWidth}px`,
          "--chat-width": `${s.chatWidth}px`,
        } as React.CSSProperties
      }
    >
      {!sidebarVisible && !small && (
        <div
          className="sidebar-edge"
          aria-hidden
          onPointerLeave={dismissPeek}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse" && windowKey) {
              cancelDismiss();
              setPeek(true);
            }
          }}
        />
      )}
      <SlidingPanel
        side="sidebar"
        mode={sidebarVisible ? "dock" : peek ? "float" : null}
        context={chapter}
      >
        {(panelMode) => (
          <Sidebar
            replay={replay}
            option={option}
            s={s}
            send={send}
            small={small}
            select={showTab}
            previewTab={(id) => {
              setZoom(null);
              dispatch({ type: "select", id });
            }}
            floating={panelMode === "float"}
            onEnter={cancelDismiss}
            onLeave={dismissPeek}
          >
            {s.player && (
              <Player
                s={s}
                send={send}
                movie={movie}
                reveal={() => {
                  if (s.inline) dispatch({ type: "inline" });
                  dispatch({ type: "openFavorite", url: film.url });
                }}
              />
            )}
          </Sidebar>
        )}
      </SlidingPanel>
      {sidebarVisible && (
        <ResizeStrip
          label="Resize sidebar"
          change={(delta) =>
            dispatch({
              type: "width",
              side: "sidebar",
              width: s.sidebarWidth + delta,
            })
          }
        />
      )}
      <main className="canvas" aria-label="Browsing panes">
        <PaneMotion
          identity={`${chapter}/${t.id}/${zoomed}`}
          topology={layoutShape(t.tree)}
        >
          <SplitTree
            tree={zoomed ? p : t.tree}
            resize={resize}
            render={(pane) => (
              <Pane
                option={option}
                hostsControls={
                  !sidebarVisible &&
                  (zoomed || pane.id === leaves(t.tree)[0].id)
                }
                pane={pane}
                active={pane.id === p.id}
                only={leaves(t.tree).length === 1}
                zoomed={zoomed}
                toggleZoom={() => setZoom(zoomed ? null : pane.id)}
                send={send}
                openAddress={() => open("address")}
              >
                <PageContent
                  doc={documentFor(urlOf(pane))}
                  go={(u) => {
                    dispatch({ type: "focus", id: pane.id });
                    dispatch({ type: "navigate", url: u });
                  }}
                  movie={movie}
                  mediaVisible={
                    s.player &&
                    pane.id ===
                      leaves(t.tree).find((v) => urlOf(v) === film.url)?.id
                  }
                  borrowed={s.inline}
                  play={showMovie}
                  restore={() => dispatch({ type: "inline" })}
                  history={s.visited}
                />
              </Pane>
            )}
          />
          <PaneOverflow
            tree={zoomed ? p : t.tree}
            canSeparate={leaves(t.tree).length > 1}
            separate={(ids) => send({ type: "separate", ids })}
          />
        </PaneMotion>
      </main>
      {t.chat && (
        <ResizeStrip
          label="Resize chat"
          change={(delta) =>
            dispatch({
              type: "width",
              side: "chat",
              width: s.chatWidth - delta,
            })
          }
        />
      )}
      <SlidingPanel
        side="chat"
        mode={t.chat ? "dock" : null}
        context={`${chapter}/${t.id}`}
      >
        {() => (
          <aside className="chat" aria-label="Tab chat">
            <header>
              <button
                disabled={!t.messages.length}
                onClick={() => send({ type: "clearChat" })}
              >
                <SquarePen size={13} /> Clear chat
              </button>
              <button
                aria-label="Close chat"
                onClick={() => send({ type: "chat" })}
              >
                <X size={14} /> Close chat
              </button>
            </header>
            <div className="transcript" ref={lastMessage}>
              {t.messages.map((m, i) => (
                <div className={"bubble " + m.role} key={i}>
                  {m.text}
                  {m.url && (
                    <button
                      onClick={() => {
                        const target = leaves(t.tree).find(
                          (x) => urlOf(x) === m.url,
                        );
                        if (target) send({ type: "focus", id: target.id });
                        else send({ type: "navigate", url: m.url! });
                      }}
                    >
                      <Globe size={11} />
                      {documentFor(m.url).title} ↗
                    </button>
                  )}
                </div>
              ))}
            </div>
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                ask(draft);
              }}
            >
              <textarea
                aria-label="Chat message"
                aria-description="Local demo with sample replies"
                placeholder="Ask about this tab…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    ask(draft);
                  }
                }}
              />

              <small>Local demo · Sample replies</small>
              <div>
                <button
                  type="button"
                  className="provider-info"
                  aria-expanded={providerInfo}
                  onClick={() => setProviderInfo(!providerInfo)}
                >
                  Configure an AI provider
                </button>
                {providerInfo && (
                  <aside role="status" className="provider-help">
                    The tour uses local sample replies. In the Mac app, open
                    Settings → AI to choose your provider.
                  </aside>
                )}
                <button aria-label="Send message" disabled={!draft.trim()}>
                  <ArrowUp size={12} /> Send
                </button>
              </div>
            </form>
          </aside>
        )}
      </SlidingPanel>
      {mode && (
        <Palette
          type={mode}
          query={q}
          setQuery={setQ}
          index={selectedIndex}
          setIndex={setIndex}
          items={items}
          close={close}
        />
      )}
    </MacWindow>
  );
  if (!children) return surface;
  return children(surface, {
    reset() {
      shell.current?.parentElement?.style.removeProperty("translate");
      tour(chapter);
    },
    replay,
    chapter,
    chatOpen: t.chat,
    opaque,
    open,
    send,
    ask,
    tour,
    toggleOpaque: () => setOpaque(!opaque),
    openTabs(urls, revealSidebar = false) {
      close();
      setZoom(null);
      if (small) setDrawer(revealSidebar);
      else if (revealSidebar && !s.sidebar) dispatch({ type: "sidebar" });
      for (const url of urls) dispatch({ type: "new", url });
    },
    dismissDrawer: () => setDrawer(false),
    split: splitShortcut,
    typeAddress(value) {
      setQ(value);
      setIndex(0);
    },
    submitAddress: () => selectedResult.current?.run(),
  });
}
