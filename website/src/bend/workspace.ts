import type {closeGroups} from "./generated/sidebar-policy";
import type {ClosedItem,PendingEntry,Favorite,NativeSession} from "./sessionBindings";
import { partitionWindow,sessionTransaction } from "./sessionHost";
import {
  type Edge,
} from "./generated/pane-ops";
import { atlas, documentFor, film, journal, library, news } from "./catalog";
import { clearSiteHistory, emptyHistory, recordChoice, recordVisit, type History } from "./history";
export type Axis = "horizontal" | "vertical";
export type Navigation = { history:string[]; cursor:number };
export type Leaf = {id:string;address:string;isPinned:boolean;pinnedAddress:string|null;originPageID?:string;favoriteID?:string|null};
export type PaneID = {id:string};
export type Tree = PaneID | {id:string;axis:Axis;ratio:number;a:Tree;b:Tree;isAutomatic?:boolean};
export type Tab = {
  id:string; title:string; pages:Leaf[]; layout:Tree; focusedPane:string;
  originTabID?:string;
  commandClickPaneID:string|null;
  chat: boolean;
  messages: { role: "user" | "assistant"; text: string; url?: string }[];
};
export type Workspace = NativeSession & {
  navigation:Record<string,Navigation>;
  zooms?:Record<string,string|null>;pendingEntry?:PendingEntry|null;
  closedItems?:ClosedItem[];addressRequest?:number;
  mru: string[];
  favorites: Favorite[];
  sidebar: boolean;
  sidebarWidth: number;
  chatWidth: number;
  serial: number;
  inline: boolean;
  player: boolean;
  history: History;
};
export type Chapter = "workspace" | "panes" | "chat" | "media" | "keys";

export function layoutShape(tree: Tree): string {
  return "axis" in tree
    ? `${tree.axis}(${layoutShape(tree.a)},${layoutShape(tree.b)})`
    : tree.id;
}
// Resolve insertion relative to the target *after* removing the source.
// Favorites use the target's old slot; tab rows specify an explicit side.
export function reorder<T>(
  list: T[],
  source: T,
  target: T,
  after = list.indexOf(source) < list.indexOf(target),
): T[] {
  if (source === target || !list.includes(source) || !list.includes(target))
    return list;
  const next = list.filter((item) => item !== source);
  next.splice(next.indexOf(target) + Number(after), 0, source);
  return next;
}
export const leaf=(id:string,address:string):Leaf=>({id,address,isPinned:false,pinnedAddress:null});
export const leaves=(t:Tree):PaneID[]=>'axis' in t?[...leaves(t.a),...leaves(t.b)]:[t];
export const windowTabs=(s:NativeSession)=>s.workspaces[0].tabs;
export {isTabPinned as tabPinned,visibleTabs as sidebarTabs,findFavorite as favoriteTarget} from "./sessionHost";
export const urlOf=(page:Leaf)=>page.address;
export const pageIn=(tab:Tab,id:string)=>tab.pages.find(p=>p.id===id)!;
export const focused=(tab:Tab)=>pageIn(tab,tab.focusedPane);
export const activeTab=(s:NativeSession)=>windowTabs(s).find(t=>t.id===s.selectedTab)!;
export const navigationFor=(s:Workspace,p:Leaf):Navigation=>s.navigation[p.id]??{history:[p.address],cursor:0};
export const paneTitle=(url:string)=>url==='bend://start'?'New tab':documentFor(url).title;
export const tabTitle=(tab:Tab)=>paneTitle(pageIn(tab,leaves(tab.layout)[0].id).address);
export const favoriteRecord=(url:string,title=paneTitle(url)):Favorite=>({id:url,address:url,launchAddress:url,title});
export {recent} from './sessionHost';
export function makeTab(id:string,p:Leaf,title=paneTitle(p.address)):Tab {
  return {id,title,pages:[p],layout:{id:p.id},focusedPane:p.id,commandClickPaneID:null,chat:false,messages:[]};
}
export function initial(chapter: Chapter = "workspace"): Workspace {
  const tabs = [
    makeTab(
      "field",
      leaf(
        "notes",
        chapter === "workspace" || chapter === "keys"
          ? "bend://start"
          : journal.url,
      ),
    ),
    makeTab("reading", leaf("index", library.url)),
    makeTab("screen", leaf("movie", film.url)),
  ];
  let s: Workspace = {
    workspaces:[{id:"workspace",tabs}], selectedTab:"field", navigation:{},
    mru: ["field", "reading", "screen"],
    favorites: [atlas.url, "bend://log", "bend://guide", news.url].map(url=>favoriteRecord(url)),
    sidebar: true,
    sidebarWidth: 250,
    chatWidth: 360,
    serial: 0,
    player: false,
    inline: false,
    history: emptyHistory(),
  };
  if (chapter === "panes" || chapter === "chat")
    s = reducer(s, { type: "split", axis: "horizontal", url: atlas.url });
  if (chapter === "chat") {
    s = reducer(s, { type: "focus", id: "notes" });
    s = reducer(s, { type: "chat" });
    s = reducer(s, { type: "ask", text: "Compare the open panes." });
  }
  if (chapter === "media") {
    s = reducer(s, { type: "select", id: "screen" });
    s = { ...s, player: true, inline: true };
  }
  return s;
}
export type Action =
  | {type:"didTearOff";id:string;pane?:string}
  | { type: "reset"; chapter: Chapter }
  | {
      type: "select" | "closeTab" | "focus" | "closePane" | "pin" | "pinPane" | "returnPinned";
      id: string;
    }
  | { type:"new";url:string;originPageID?:string;afterCurrent?:boolean;inBackground?:boolean }
  | {type:"closeGroup";group:keyof typeof closeGroups;anchor:string}
  | {type:"showChangelog"|"showHistory"|"showChatHistory"}
  | {type:"reopenClosed"}|{type:"cancelEntry"}|{type:"clearZoom"}|{type:"toggleZoom";id:string}
  | {type:"openLocation";url:string;chosenQuery?:string}
  | { type: "openFavorite" | "clearSite"; url: string }
  | { type:"navigate"; url:string; chosenQuery?:string }
  | { type: "favorite"; url: string; pane?: string; add?: boolean }
  | { type:"linkPane"; url:string; source:string }
  | { type: "duplicate"; id: string }
  | {type:"movePaneToTab";from:string;tab:string}
  | { type: "separate"; ids: string[] }
  | { type: "split"; axis: Axis; url: string }
  | { type: "resize"; base: Tree; next: Tree }
  | { type: "width"; side: "chat" | "sidebar"; width: number }
  | {
      type:
        | "back"
        | "forward"
        | "sidebar"
        | "chat"
        | "inline"
        | "play"
        | "dismissPlayer"
        | "clearChat";
    }
  | { type: "ask"; text: string }
  | {
      type: "reorder";
      from: string;
      to: string;
      kind: "tab" | "favorite";
      after?: boolean;
    }
  | { type: "joinTabs"; from: string; to: string; pane?: string; edge?: Edge }
  | {
      type: "movePane";
      from: string;
      to: string;
      edge: "left" | "right" | "top" | "bottom";
    }
  | { type: "detach"; id: string; anchor?: string; after?: boolean };
export function reducer(s: Workspace, a: Action & {at?:number}): Workspace {
  const next=reduceWorkspace(s,a);
  // The view supplies the clock at dispatch, so replay and React's double invocation
  // are deterministic. Selection, drag moves and chapter initialization aren't visits.
  if(a.at===undefined || next===s) return next;
  if(a.type==='new' && a.inBackground){const page=windowTabs(next).find(t=>!windowTabs(s).some(old=>old.id===t.id));return page?{...next,history:recordVisit(next.history,a.url,paneTitle(a.url),a.at)}:next}
  const page=focused(activeTab(next));
  if(a.type==="openLocation" || a.type==="navigate" || a.type==="returnPinned" || a.type==="split" || a.type==="linkPane" || a.type==="new" ||
     (a.type==="openFavorite" && windowTabs(next).length>windowTabs(s).length) ||
     ((a.type==="back" || a.type==="forward") && page.id===focused(activeTab(s)).id && navigationFor(next,page).cursor!==navigationFor(s,focused(activeTab(s))).cursor)) {
    const url=urlOf(page);
    const history=(a.type==="navigate" || a.type==="openLocation") && a.chosenQuery
      ? recordChoice(s.history,url,a.chosenQuery,a.at) : s.history;
    return {...next,history:recordVisit(history,url,paneTitle(url),a.at)};
  }
  return next;
}
function reduceWorkspace(s: Workspace, a: Action): Workspace {
  const t = activeTab(s),
    p = focused(t);
  const withTabs=(tabs:Tab[])=>({...s,workspaces:[{...s.workspaces[0],tabs}]});
  const edit=(tab:Tab)=>withTabs(windowTabs(s).map(t=>t.id===tab.id?tab:t));
  const select=(state:Workspace,id:string)=>({...state,selectedTab:id,mru:[id,...state.mru.filter(k=>k!==id)]});
  switch (a.type) {
    case "didTearOff": {const plan=partitionWindow(s,a.id,a.pane);return plan?.kind==='transfer'?plan.source:s}
    case "reset":
      return initial(a.chapter);
    case "select":
      return windowTabs(s).some((t) => t.id === a.id) ? select(s, a.id) : s;
    case "closeGroup": case "showHistory": case "showChatHistory": case "showChangelog":
    case "new": case "duplicate": case "reopenClosed": case "cancelEntry": case "openLocation":
    case "linkPane": case "navigate": case "forward": case "back": case "closeTab": case "closePane": case "split":
    case "focus": case "toggleZoom": case "pin": case "pinPane": case "returnPinned": case "favorite": case "joinTabs": case "reorder":
      return sessionTransaction(s,a);
    case "clearSite": {
      return {...s,history:clearSiteHistory(s.history,a.url)};
    }
    case "clearZoom": return {...s,zooms:{...s.zooms,[t.id]:null}};
    case "movePaneToTab": case "movePane": case "detach": case "separate": return sessionTransaction(s,a);
    case "resize":
      return a.base === t.layout ? edit({ ...t, layout: a.next }) : s;
    case "width":
      return a.side === "chat"
        ? { ...s, chatWidth: Math.max(200, Math.min(600, a.width)) }
        : { ...s, sidebarWidth: Math.max(200, Math.min(400, a.width)) };
    case "sidebar":
      return { ...s, sidebar: !s.sidebar };
    case "clearChat":
      return edit({ ...t, messages: [] });
    case "chat":
      return edit({ ...t, chat: !t.chat });
    case "play":
      return { ...s, player: true };
    case "inline":
      return { ...s, player: true, inline: !s.inline };
    case "dismissPlayer":
      return { ...s, player: false, inline: false };
    case "openFavorite":
      return s.favorites.some(f=>f.id===a.url)?sessionTransaction(s,{type:"openFavorite",url:a.url}):sessionTransaction(s,{type:"new",url:a.url});
    case "ask": {
      const text = a.text.trim();
      if (!text) return s;
      const pages = t.pages.map((p) => documentFor(urlOf(p))),
        doc = documentFor(urlOf(p));
      const reply = /compare|both|panes/i.test(text)
        ? pages.map((d) => `${d.title}: ${d.summary}`).join("\n\n")
        : `From ${doc.title}: ${doc.summary}`;
      return edit({
        ...t,
        chat: true,
        messages: [
          ...t.messages,
          { role: "user", text },
          { role: "assistant", text: reply, url: doc.url },
        ],
      });
    }
  }
}
