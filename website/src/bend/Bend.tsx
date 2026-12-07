import type {DesktopHistory} from "./desktopHistory";
import {defaultHandleShadow} from "./tabHandleMaterial";
import {glassStyle} from "./titlebarGlass";
import {tearOff} from "./dragPreview";
import {ContextMenu} from "../macos/ContextMenu";
import {linkHit,type LinkTarget} from "./linkTarget";
import {restoreWorkspace,serializeWorkspace} from "./restoreWorkspace";
import {recentRows,mayFavorite,pinnedReturn,canNavigateBack} from "./sessionHost";
import {hostsControls,linkOptions,linkMenuChoices} from "./generated/navigation-policy";
import "./app.css";
import { BrowserShell } from "./generated/BrowserChrome";
import { ResizeStrip } from "../macos/ResizeStrip";
import { useWindowFocus } from "../macos/useWindowFocus";
import { lazy,Suspense,useCallback, useEffect, useMemo, useSyncExternalStore, useRef, useState } from "react";
import {
  SlidersHorizontal,ArrowUp,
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
import { atlas, docs, documentFor, film } from "./catalog";
import {
  activeTab,
  sidebarTabs,
  focused,
  initial,
  leaves,pageIn,navigationFor,
  reducer,
  tabTitle,
  tabPinned,
  urlOf,
  type Chapter,
  type Action,
  type Axis,
  type Tree,
  type Workspace, makeTab, leaf,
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
import { addressModel } from "./address";
import { alternateCommand,commandEnabled } from "./generated/sidebar-policy";
import { fits } from "./searchMatch";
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
const titlebarEditor=new URLSearchParams(location.search).has("titlebarGlass");
const HandleEditor=lazy(()=>import("./TabHandleLab"));
const GlassLab=lazy(()=>import("./GlassLab"));
const noSubscription=()=>()=>{};
const noHistory=()=>null;
export default function Bend({
  children, windowStorage, historyOwner, initialURL, windowKey=true, glassTools=true, onNewWindow, onWindowMove,
}: {
  windowStorage?:string;
  historyOwner?:DesktopHistory;
  initialURL?:string;
  windowKey?:boolean;
  glassTools?:boolean;
  onNewWindow?:(url?:string)=>void;
  onWindowMove?:(translate:string)=>void;
  children?: (
    surface: React.ReactNode,
    controls: WorkspaceControls,
    state: Workspace,
    toggleZoom:(id:string)=>void,
  ) => React.ReactNode;
}) {
  const replay = useRef<TabDragSurface | null>(null);
  const [chapter, setChapter] = useState<Chapter>("workspace");
  const [local,setLocal]=useState(()=>{
    const key=windowStorage;
    const state=initial();
    if (!key) return state;
    try {
      const raw=sessionStorage.getItem(key);
      if(raw){return restoreWorkspace(raw);}
    } catch { /* Start fresh if storage is unavailable or obsolete. */ }
    const tab=makeTab("main",leaf("page",initialURL??"bend://start"));
    return {...state,workspaces:[{id:"workspace",tabs:[tab]}],selectedTab:tab.id,mru:[tab.id],favorites:[]};
  });
  const liveSession=useRef(local);
  useSyncExternalStore(historyOwner?.subscribe??noSubscription,historyOwner?.snapshot??noHistory);
  const s=historyOwner?.view(local)??local;
  useEffect(()=>{if(windowStorage)try{sessionStorage.setItem(windowStorage,serializeWorkspace(local,!!historyOwner))}catch{/* The live window remains usable. */}},[local,windowStorage,historyOwner]);
  const dispatch=useCallback((action:Action)=>{
    const event={...action,at:Date.now()/1000};
    const next=historyOwner?historyOwner.apply(liveSession.current,event):reducer(liveSession.current,event);
    liveSession.current=next;setLocal(next);
  },[historyOwner]);
  const [requestedMode, setMode] = useState<Mode>(null),
    [q, setQ] = useState(""),
    [index, setIndex] = useState<number | null>(null),
    [allowAutofill, setAllowAutofill] = useState(false),
    [draft, setDraft] = useState("");
  const mode=s.cycle?"recent":requestedMode;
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
  useWindowFocus(shell,windowKey);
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
  useEffect(()=>{if(windowStorage && s.addressRequest)open("address")},[windowStorage,s.addressRequest]);
  const t = activeTab(s),
    p = focused(t),
    url = urlOf(p),
    nav=navigationFor(s,p), favorite=s.favorites.find(f=>f.id===p.favoriteID);
  const zoom=s.zooms?.[t.id];
  const zoomed = zoom === p.id && leaves(t.layout).length > 1;

  const send: typeof dispatch = (a: Action) => {
    if (a.type === "closePane" || a.type === "closeTab") {
      const tab =
        a.type === "closePane" ? t : s.workspaces[0].tabs.find((tab) => tab.id === a.id);
      if (
        tab &&
        (a.type === "closeTab"
          ? tabPinned(tab)
          : tab.pages.find((p) => p.id === a.id)?.isPinned)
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
    if(s.cycle)dispatch({type:"cycleFinish",commit:false});
    setMode(null);
  }
  function open(m: Mode) {
    close();
    setDrawer(false);
    setQ("");
    setIndex(null);
    if(m==="recent")dispatch({type:"cycleStep",step:0});else setMode(m);
  }
  function showTab(id: string) {
    dispatch({ type: "select", id });
    if (small) setDrawer(false);
  }
  function tour(c: Chapter) {
    close();
    dispatch({type:"clearZoom"});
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
  function paletteCommands() {
    const tabBindings = tabActions(t, sidebarTabs(s), s, send);
    const commandRuns: Record<string, (() => void) | undefined> = Object.fromEntries(tabBindings.map(item => [item.id,item.run]));
    Object.assign(commandRuns, {
      chat: () => { if (!t.chat) send({type:"chat"}); },
      sidebar: () => send({type:"sidebar"}),
      pinPane: () => send({type:"pinPane",id:p.id}),
      back: () => send({type:"back"}),
      forward: () => send({type:"forward"}),
      returnPinned: () => send({type:"returnPinned",id:p.id}),
      changelog: () => send({type:"showChangelog"}),
      history: () => send({type:"showHistory"}),
      "chat-history": () => send({type:"showChatHistory"}),
      copyPageURL: navigator.clipboard ? () => void navigator.clipboard.writeText(url).catch(()=>{}) : undefined,
    });
    const commandState = {canFavorite:mayFavorite(s,t.id),canReturn:!!pinnedReturn(s,p),canBack:canNavigateBack(s,p),canForward:nav.cursor+1<nav.history.length,isBuiltin:documentFor(url).kind==="native",hasAddress:!!url,tabPinned:tabPinned(t),panePinned:p.isPinned,favorite:!!favorite,sidebarVisible:s.sidebar};
    const commands: Item[] = native.commands.map(row => {
      const perform = commandEnabled(row.id,commandState) ? commandRuns[row.id] : undefined, Icon = symbols[row.icon] ?? Command;
      return {...row, ...(alternateCommand(row.id,commandState) ? native.variants[row.id as keyof typeof native.variants] : {}),
        icon: <Icon/>, disabled:!perform, run: () => { if (perform) { perform(); close(); } }};
    });
    // The playground also exposes these real main-menu actions through its palette.
    const main: Record<string, () => void> = {openLocation:()=>open("address"), newTab:run({type:"new",url:"bend://start"}),
      splitRight:run({type:"split",axis:"horizontal",url:atlas.url}), splitBelow:run({type:"split",axis:"vertical",url:atlas.url})};
    if(s.closedItems?.length) main.reopenClosed=run({type:"reopenClosed"});
    if(onNewWindow) main.newWindow=onNewWindow;
    const mainIcons: Record<string,typeof Globe> = {openLocation:Search,newTab:Plus,splitRight:SquareSplitHorizontal,splitBelow:RectangleVertical};
    for (const {id,title,menu} of native.main) if (main[id]) {
      const Icon = mainIcons[id] ?? Command;
      commands.push({id,title,detail:menu,icon:<Icon/>,run:main[id]});
    }
    commands.push({id:"recent",title:"Recent Tabs",detail:"Switch in most-recently-used order",icon:<Layers/>,run:()=>open("recent")},
      {id:"film",title:"Open Screening Room",detail:"Play the demo film in the mini-player",icon:<ArrowUpRight/>,run:run({type:"openFavorite",url:film.url})});
    if (leaves(t.layout).length > 1) commands.push({id:"detach",title:"Move Pane to New Tab",detail:"Separate the focused pane",icon:<ExternalLink/>,run:run({type:"detach",id:p.id})});
    return commands;
  }
  const address = useMemo(()=>mode === "address" ? addressModel(q,s.history,allowAutofill,Date.now()/1000,docs) : null,
    [mode,q,s.history,allowAutofill]);
  const addressItems: Item[] = (address?.rows ?? []).map((row,i)=>({
    addressText:row.kind==="action"?q:row.url,id:row.kind === "action" ? "entered" : `${row.kind}:${i}:${row.url}`, title:row.title, detail:row.detail,
    icon:row.kind === "history" ? <Globe/> : <Search/>, run:run({type:"openLocation",url:row.url,chosenQuery:row.kind==="history" ? q : undefined}),
  }));
  const items: Item[] =
    mode === "recent"
      ? recentRows(s).map((row,i)=>({...row, run:()=>{dispatch({type:"cycleHighlight",index:i});dispatch({type:"cycleFinish",commit:true})}}))
      : mode === "commands"
        ? paletteCommands().filter((i) => fits(q, i.title + " " + i.detail))
        : addressItems;
  const preferredIndex = s.cycle?.index ?? index ?? address?.selected ?? 0;
  const selectedIndex = items[preferredIndex]?.disabled ? items.findIndex(i=>!i.disabled) : preferredIndex;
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
      if (!mode) setDrawer(false);
    };
    const blur = () => setMode(null);
    window.addEventListener("keydown", dismiss);
    if(windowStorage)window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", dismiss);
      window.removeEventListener("blur", blur);
    };
  }, [mode,windowStorage]);
  useEffect(()=>{
    const down=(event:KeyboardEvent)=>{
      if(!windowKey || event.defaultPrevented || !shell.current?.contains(document.activeElement))return;
      if(event.key==='Tab' && event.ctrlKey && !event.altKey && !event.metaKey){
        event.preventDefault();setMode(null);dispatch({type:'cycleStep',step:event.shiftKey?-1:1});
      }
    };
    const up=(event:KeyboardEvent)=>{if(event.key==='Control'&&liveSession.current.cycle)dispatch({type:'cycleFinish',commit:true})};
    const cancel=()=>{if(liveSession.current.cycle)dispatch({type:'cycleFinish',commit:false})};
    if(!windowKey)cancel();
    window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',cancel);
    return ()=>{window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',cancel)};
  },[windowKey,dispatch]);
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
  const [glassOpen,setGlassOpen]=useState(false);
  const sidebarVisible = small ? drawer : s.sidebar;
  const showMovie = () => {
    dispatch({ type: "play" });
    movie.toggle();
  };
  const sidebar = (visible: boolean) => (
    <>
      <SlidingPanel
        side="sidebar"
        mode={visible ? "dock" : peek ? "float" : null}
        context={chapter}
      >
        {(panelMode) => (
          <Sidebar
            editorToggle={glassTools && <button className="chrome-button" title={titlebarEditor?'Titlebar glass':'Tab handles'} aria-label={titlebarEditor?'Titlebar glass':'Tab handles'} aria-expanded={glassOpen} onClick={()=>setGlassOpen(!glassOpen)}><SlidersHorizontal size={14}/></button>}
            replay={replay}
            option={option}
            s={s}
            send={send}
            small={small}
            select={showTab}
            previewTab={(id,clearZoom=false) => {
              dispatch({ type: "select", id });
              if(clearZoom)dispatch({type:"clearZoom"});
            }}
            floating={panelMode === "float"}
            onEnter={cancelDismiss}
            onLeave={dismissPeek}
          >
            {glassTools && glassOpen && <div className="glass-lab">
              <Suspense fallback={<small>Loading controls…</small>}>{titlebarEditor?<GlassLab shell={shell} opaque={opaque} openSample={url=>dispatch({type:'new',url})}/>:<HandleEditor shell={shell} title={tabTitle(t)}/>}</Suspense>
            </div>}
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
      {visible && (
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
    </>
  );
  const [link,setLink]=useState<LinkTarget|null>(null);
  const linkAction=useRef(false);
  const presentLink=(target:LinkTarget)=>{linkAction.current=false;setLink(target)};
  const showLink=(e:React.MouseEvent|React.KeyboardEvent)=>{
    const source=(e.target as Element).closest<HTMLElement>('.tree-leaf')?.dataset.pane;
    const target=source && linkHit(e.nativeEvent,source);
    if(target){e.preventDefault();presentLink(target)}
  };
  const canvas = (
    <main className="canvas" aria-label="Browsing panes" onContextMenu={showLink} onKeyDown={e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')showLink(e)}}>
      {link && <ContextMenu key={`${link.source}:${link.url}:${link.x}:${link.y}`} label="Link actions" at={link} finalFocus={()=>linkAction.current?shell.current:link.trigger} onClose={()=>setLink(null)} entries={linkMenuChoices.map(({value:destination,label})=>({label,disabled:destination==='newWindow'&&!onNewWindow,run:()=>{
        linkAction.current=true;
        if(destination==='newTab')dispatch({type:'new',url:link.url,originPageID:link.source,...linkOptions});
        else if(destination==='newPane')dispatch({type:'linkPane',source:link.source,url:link.url});
        else onNewWindow?.(link.url);
      }}))}/>}
      <PaneMotion
        identity={`${chapter}/${t.id}/${zoomed}`}
        topology={layoutShape(t.layout)}
      >
        <SplitTree
          tree={zoomed ? {id:p.id} : t.layout}
          resize={resize}
          render={(id) => {const pane=pageIn(t,id);return (
            <Pane
              session={()=>liveSession.current}
              dropPane={(frame,point,owner,id)=>tearOff(frame,point,liveSession.current,owner,send,id)}
              option={option} canForward={navigationFor(s,pane).cursor+1<navigationFor(s,pane).history.length}
              canBack={canNavigateBack(s,pane)} returnAddress={pinnedReturn(s,pane)}
              hostsControls={hostsControls(sidebarVisible,false,pane.id,zoomed?p.id:null,leaves(t.layout)[0].id)}
              pane={pane}
              active={pane.id === p.id}
              pageCount={leaves(t.layout).length}
              zoomed={zoomed}
              toggleZoom={() => dispatch({type:"toggleZoom",id:pane.id})}
              send={send}
              openAddress={() => open("address")}
            >
              <PageContent
                linkContext={{source:pane.id,open:presentLink}} doc={documentFor(urlOf(pane))}
                go={(u,newTab) => {
                  if(newTab){dispatch({type:"new",url:u,originPageID:pane.id,...linkOptions});return}
                  dispatch({ type: "focus", id: pane.id });
                  dispatch({ type: "navigate", url: u });
                }}
                movie={movie}
                mediaVisible={
                  s.player &&
                  pane.id ===
                    t.pages.find((v) => urlOf(v) === film.url)?.id
                }
                borrowed={s.inline}
                play={showMovie}
                restore={() => dispatch({ type: "inline" })}
                history={s.history}
              />
            </Pane>
          )}}
        />
        <PaneOverflow
          tree={zoomed ? {id:p.id} : t.layout}
          canSeparate={leaves(t.layout).length > 1}
          separate={(ids) => send({ type: "separate", ids })}
        />
      </PaneMotion>
    </main>
  );
  const chat = (
    <>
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
                        const target = t.pages.find(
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
    </>
  );
  const surface = (
    <MacWindow
      shell={shell}
      onWindowMove={onWindowMove}
      canDrag={(target) =>
        !!target.closest(".sidebar,.pane-head") &&
        !(
          target.matches(".tablist") &&
          target.scrollHeight > target.clientHeight
        ) &&
        !target.closest("button,.pane-tools,.lights,.player,.glass-lab,[data-tab-slot]")
      }
      className={`bend-surface browser${opaque ? " opaque" : ""}`}
      data-key={windowKey}
      data-tab={t.id}
      aria-label="Bend demo window"
      style={
        {
          ...glassStyle,
          "--default-tab-handle-shadow":defaultHandleShadow,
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
      <BrowserShell side="left" visible={sidebarVisible} sidebar={sidebar} canvas={canvas} chat={chat} />
      {mode && (
        <Palette key={mode}
          type={mode}
          query={q}
          completion={address?.completion}
          setQuery={(value,autofill) => { setQ(value); setAllowAutofill(autofill); setIndex(null); }}
          index={selectedIndex}
          cycleStep={step=>dispatch({type:"cycleStep",step})}
          setIndex={i=>mode==="recent"?dispatch({type:"cycleHighlight",index:i}):setIndex(i)}
          items={items}
          close={escape=>{if(escape&&windowStorage&&mode==="address")dispatch({type:"cancelEntry"});close()}}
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
      dispatch({type:"clearZoom"});
      if (small) setDrawer(revealSidebar);
      else if (revealSidebar && !s.sidebar) dispatch({ type: "sidebar" });
      for (const url of urls) dispatch({ type: "new", url });
    },
    dismissDrawer: () => setDrawer(false),
    split: splitShortcut,
    typeAddress(value) {
      setQ(value);
      setAllowAutofill(true);
      setIndex(null);
    },
    submitAddress: () => selectedResult.current?.run(),
  },s,id=>dispatch({type:"toggleZoom",id}));
}
