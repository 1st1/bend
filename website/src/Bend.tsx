import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  ArrowUp,
  SquarePen,
  ArrowUpRight,
  Command,
  CornerDownLeft,
  ExternalLink,
  Globe,
  History,
  Layers,
  MessageCircle,
  PanelLeft,
  PanelRight,
  Pin,
  Plus,
  RectangleVertical,
  RotateCcw,
  Search,
  SquareSplitHorizontal,
  Star,
  X,
} from "lucide-react";
import { atlas, docs, documentFor, film, resolve } from "./catalog";
import {
  activeTab,
  focused,
  initial,
  leaves,
  recent,
  reducer,
  tabTitle,
  urlOf,
  type Chapter,
  type Action,
} from "./workspace";
import { Palette, Pane, Sidebar, SplitTree, type Item } from "./Chrome";
import { PageContent } from "./Pages";
import { Player, useFilm } from "./Player";
import { ControlLens, WindowLens, wallpaper } from "./WindowLens";
import { PaneMotion, SlidingPanel } from "./Motion";
import { layoutShape } from "./workspace";
import { WindowFrame } from "./WindowFrame";
export const chapters: {
  id: Chapter;
  title: string;
  caption: string;
  hint: string;
}[] = [
  {
    id: "workspace",
    title: "A place for everything",
    caption: "The sidebar",
    hint: "Click a favorite, pin a tab with Alt-click, or drag tabs into a new order.",
  },
  {
    id: "panes",
    title: "Keep both in sight",
    caption: "Split panes",
    hint: "Drag a pane by its title onto another edge. Drag the divider to give a page more room.",
  },
  {
    id: "chat",
    title: "Ask in context",
    caption: "Tab chat",
    hint: "The demo uses local sample replies about the open panes. Click a source to return to it.",
  },
  {
    id: "media",
    title: "Bring the film along",
    caption: "Mini-player",
    hint: "Press play on the sidebar film. Use Video options to return it to its page.",
  },
  {
    id: "keys",
    title: "Stay on the keys",
    caption: "Quick commands",
    hint: "Search for a command, hover or use arrow keys, and press Return. Try Recent Tabs, too.",
  },
];
type Mode = "commands" | "address" | "recent" | null;
const fold = (s: string) => s.toLowerCase().replace(/[’']/g, "");
const fits = (q: string, s: string) =>
  fold(q)
    .split(/\s+/)
    .every((w) => fold(s).includes(w));
export default function Bend() {
  const [chapter, setChapter] = useState<Chapter>("workspace");
  const [s, dispatch] = useReducer(reducer, "workspace", initial);
  const [mode, setMode] = useState<Mode>(null),
    [q, setQ] = useState(""),
    [index, setIndex] = useState(0),
    [draft, setDraft] = useState("");
  const [providerInfo, setProviderInfo] = useState(false);
  const [opaque, setOpaque] = useState(false);
  const [windowKey, setWindowKey] = useState(() => document.hasFocus());
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setWindowKey(document.hasFocus() && !document.hidden),
      );
    };
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const shell = useRef<HTMLDivElement>(null),
    held = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    cycle = useRef<{ ids: string[]; idx: number } | null>(null);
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
    url = urlOf(p);
  const [zoom, setZoom] = useState<string | null>(null);
  const zoomed = zoom === p.id && leaves(t.tree).length > 1;
  const chapterIndex = chapters.findIndex((c) => c.id === chapter);
  const send: typeof dispatch = (a: Action) => {
    if (a.type === "closePane" || a.type === "closeTab") {
      const tab =
        a.type === "closePane" ? t : s.tabs.find((tab) => tab.id === a.id);
      if (tab?.pinned) {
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
    if (timer.current) clearTimeout(timer.current);
    held.current = false;
    cycle.current = null;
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
  const commands: Item[] = [
    {
      id: "loc",
      title: "Open Location",
      detail: "Search pages or enter an address",
      badge: "⌘L",
      icon: <Search />,
      run: () => open("address"),
    },
    {
      id: "right",
      title: "Split Right",
      detail: "Open a page beside this pane",
      icon: <SquareSplitHorizontal />,
      run: run({ type: "split", axis: "horizontal", url: atlas.url }),
    },
    {
      id: "below",
      title: "Split Below",
      detail: "Stack another page below this pane",
      icon: <RectangleVertical />,
      run: run({ type: "split", axis: "vertical", url: atlas.url }),
    },
    {
      id: "chat",
      title: t.chat ? "Hide Chat" : "Show Chat",
      detail: "Chat about the pages in this tab",
      icon: <MessageCircle />,
      run: run({ type: "chat" }),
    },
    {
      id: "recent",
      title: "Recent Tabs",
      detail: "Switch in most-recently-used order",
      badge: "⌃Tab",
      icon: <Layers />,
      run: () => open("recent"),
    },
    {
      id: "new",
      title: "New Tab",
      detail: "Start with an empty page",
      badge: "⌘T",
      icon: <Plus />,
      run: run({ type: "new", url: "bend://start" }),
    },
    {
      id: "fav",
      title: s.favorites.includes(url)
        ? "Remove from Favorites"
        : "Add Tab to Favorites",
      detail: "Save the active pane’s website",
      icon: <Star />,
      run: run({ type: "favorite", url }),
    },
    {
      id: "pin",
      title: t.pinned ? "Unpin Tab" : "Pin Tab",
      detail: "Protect this tab from closing",
      icon: <Pin />,
      run: run({ type: "pin", id: t.id }),
    },
    ...(leaves(t.tree).length > 1
      ? [
          {
            id: "detach",
            title: "Move Pane to New Tab",
            detail: "Separate the focused pane",
            icon: <ExternalLink />,
            run: run({ type: "detach", id: p.id }),
          },
        ]
      : []),
    {
      id: "sidebar",
      title: "Toggle Sidebar",
      detail: "Show or hide your tabs",
      icon: <PanelLeft />,
      run: run({ type: "sidebar" }),
    },
    {
      id: "film",
      title: "Open Screening Room",
      detail: "Play the demo film in the mini-player",
      icon: <ArrowUpRight />,
      run: run({ type: "openFavorite", url: film.url }),
    },
    ...(!t.pinned
      ? [
          {
            id: "close",
            title: "Close Tab",
            detail: "Close the active tab",
            icon: <X />,
            run: run({ type: "closeTab", id: t.id }),
          },
        ]
      : []),
  ];
  const addressItems: Item[] = [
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
    .filter(
      (i) =>
        (!i.id.startsWith("bend:") || q.trim().length >= 2) &&
        fits(q, i.title + " " + i.detail),
    );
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
          badge: s.favorites.includes(urlOf(focused(tab)))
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
  const keyActions = useRef({ s, mode, items, index, send });
  keyActions.current = { s, mode, items, index, send };
  useEffect(() => {
    const root = shell.current!;
    const cancel = () => close();
    const down = (e: KeyboardEvent) => {
      if (!root.contains(document.activeElement)) return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        if (keyActions.current.mode || held.current) {
          e.preventDefault();
          close();
        } else setDrawer(false);
        return;
      }
      if (e.ctrlKey && k === "tab") {
        e.preventDefault();
        const c = cycle.current ?? {
          ids: recent(keyActions.current.s).map((t) => t.id),
          idx: 0,
        };
        c.idx = (c.idx + (e.shiftKey ? -1 : 1) + c.ids.length) % c.ids.length;
        cycle.current = c;
        held.current = true;
        setIndex(c.idx);
        if (!timer.current)
          timer.current = setTimeout(() => {
            setMode("recent");
          }, 120);
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        if (k === "l" || (k === "p" && e.shiftKey)) {
          e.preventDefault();
          open(k === "l" ? "address" : "commands");
        } else if (e.shiftKey && k === "s") {
          e.preventDefault();
          keyActions.current.send({ type: "sidebar" });
        } else if (k === "w" && !keyActions.current.mode) {
          e.preventDefault();
          const tab = activeTab(keyActions.current.s);
          keyActions.current.send(
            e.shiftKey
              ? { type: "closeTab", id: tab.id }
              : { type: "closePane", id: tab.focus },
          );
        } else if (k === "d") {
          e.preventDefault();
          dispatch({
            type: "split",
            axis: e.shiftKey ? "vertical" : "horizontal",
            url: "bend://start",
          });
        } else if (e.shiftKey && k === "c") {
          e.preventDefault();
          dispatch({ type: "chat" });
        } else if (e.shiftKey && k === "enter") {
          e.preventDefault();
          const id = activeTab(keyActions.current.s).focus;
          setZoom((z) => (z === id ? null : id));
        } else if (k === "t") {
          e.preventDefault();
          dispatch({ type: "new", url: "bend://start" });
          open("address");
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Control" && held.current && cycle.current) {
        const c = cycle.current;
        dispatch({ type: "select", id: c.ids[c.idx] });
        close();
      }
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", cancel);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const setRow = (i: number) => {
    setIndex(i);
    if (cycle.current) cycle.current.idx = i;
  };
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
    (id: string, ratio: number) => dispatch({ type: "resize", id, ratio }),
    [],
  );
  const sidebarVisible = small ? drawer : s.sidebar;
  const showMovie = () => {
    dispatch({ type: "play" });
    movie.toggle();
  };
  return (
    <section
      id="playground"
      className="playground"
      aria-label="Bend interactive tour"
    >
      <div className="tour-heading">
        <span className="kicker">
          <i className="live-dot" /> INTERACTIVE WORKSPACE
        </span>
        <span className="desktop-label">
          Click inside. Make it yours. <CornerDownLeft size={13} />
        </span>
      </div>
      <div className="stage">
        <div
          className="stage-grain"
          style={{ backgroundImage: `url("${wallpaper}")` }}
          aria-hidden="true"
        />
        <div className="window-seat">
          <div
            className={`browser${opaque ? " opaque" : ""}`}
            data-key={windowKey}
            data-pane-lens={
              new URLSearchParams(location.search).get("paneLens") === "off"
                ? undefined
                : "svg"
            }
            ref={shell}
            role="region"
            aria-label="Bend demo window"
            tabIndex={0}
            onDragEndCapture={(e) => {
              delete e.currentTarget.dataset.dragKind;
              delete e.currentTarget.dataset.dragId;
            }}
            onDropCapture={(e) => {
              const shell = e.currentTarget;
              queueMicrotask(() => {
                delete shell.dataset.dragKind;
                delete shell.dataset.dragId;
              });
            }}
            onPointerDown={(e) => {
              if (
                !shell.current?.contains(document.activeElement) &&
                !(e.target as Element).closest("button,input,textarea,a")
              )
                shell.current?.focus({ preventScroll: true });
            }}
            style={
              {
                "--sidebar-width": `${s.sidebarWidth}px`,
                "--chat-width": `${s.chatWidth}px`,
              } as React.CSSProperties
            }
          >
            <WindowLens opaque={opaque} />
            <ControlLens />
            <WindowFrame />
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
                            leaves(t.tree).find((v) => urlOf(v) === film.url)
                              ?.id
                        }
                        borrowed={s.inline}
                        play={showMovie}
                        restore={() => dispatch({ type: "inline" })}
                        history={s.visited}
                      />
                    </Pane>
                  )}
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
                              if (target)
                                send({ type: "focus", id: target.id });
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
                          The tour uses local sample replies. In the Mac app,
                          open Settings → AI to choose your provider.
                        </aside>
                      )}
                      <button
                        aria-label="Send message"
                        disabled={!draft.trim()}
                      >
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
                index={index}
                setIndex={setRow}
                items={items}
                close={close}
              />
            )}
          </div>
        </div>
      </div>
      <div className="demo-access" aria-label="Demo shortcuts">
        <button aria-pressed={opaque} onClick={() => setOpaque(!opaque)}>
          <Layers /> Opaque chrome
        </button>
        <button onClick={() => open("address")}>
          <Search />
          Address <kbd>⌘ L</kbd>
        </button>
        <button onClick={() => open("commands")}>
          <Command />
          Commands <kbd>⇧ ⌘ P</kbd>
        </button>
        <button onClick={() => open("recent")}>
          <History />
          Recent tabs <kbd>⌃ Tab</kbd>
        </button>
        <button onClick={() => send({ type: "chat" })}>
          <PanelRight />
          Chat
        </button>
        <button
          aria-label="Reset chapter"
          title="Reset this chapter"
          onClick={() => tour(chapter)}
        >
          <RotateCcw />
        </button>
      </div>
      <div className="chapter-nav" aria-label="Tour chapters">
        {chapters.map((c, i) => (
          <button
            key={c.id}
            aria-pressed={chapter === c.id}
            onClick={() => tour(c.id)}
          >
            <span>0{i + 1}</span>
            {c.caption}
            {chapter === c.id && <span className="chapter-mark">●</span>}
          </button>
        ))}
      </div>
      <div className="tour-note" aria-live="polite">
        <strong>{chapters[chapterIndex].title}.</strong>{" "}
        {chapters[chapterIndex].hint}
      </div>
    </section>
  );
}
function ResizeStrip({
  label,
  change,
}: {
  label: string;
  change: (n: number) => void;
}) {
  const last = useRef(0);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      className="resize-strip"
      onPointerDown={(e) => {
        last.current = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          change(e.clientX - last.current);
          last.current = e.clientX;
        }
      }}
    />
  );
}
