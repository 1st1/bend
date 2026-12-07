import type {ClosedItem,PendingEntry} from "./sessionBindings";
import { sessionTransaction, isTabPinned,visibleTabs,findFavorite } from "./sessionHost";
import {
  removing as remove, replacingNode, inserting, type Edge,
} from "./generated/pane-ops";
import { atlas, documentFor, film, journal, library, news } from "./catalog";
import { clearSiteHistory, emptyHistory, recordChoice, recordVisit, type History } from "./history";
export type Axis = "horizontal" | "vertical";
export type Leaf = {
  id: string;
  history: string[];
  cursor: number;
  pinned?: boolean;
  pinnedURL?: string;
  originPageID?:string;
};
export type Tree =
  | Leaf
  | { id: string; axis: Axis; ratio: number; isAutomatic?: boolean; a: Tree; b: Tree };
export type Tab = {
  id: string;
  tree: Tree;
  focus: string;
  originTabID?:string;
  commandClickPaneID?:string;
  chat: boolean;
  messages: { role: "user" | "assistant"; text: string; url?: string }[];
};
export type Workspace = {
  zooms?:Record<string,string|null>;pendingEntry?:PendingEntry|null;
  closedItems?:ClosedItem[];addressRequest?:number;
  tabs: Tab[];
  active: string;
  mru: string[];
  favorites: string[];
  favoritePanes: Record<string, string>;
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
export const leaf = (id: string, url: string): Leaf => ({
  id,
  history: [url],
  cursor: 0,
});
export const leaves = (t: Tree): Leaf[] =>
  "axis" in t ? [...leaves(t.a), ...leaves(t.b)] : [t];
export function tabPinned(tab:Tab){return isTabPinned(tab)}
export const urlOf = (p: Leaf) => p.history[p.cursor];
export const focused = (t: Tab) =>
  leaves(t.tree).find((p) => p.id === t.focus)!;
export const activeTab = (s: Workspace) =>
  s.tabs.find((t) => t.id === s.active)!;
export function sidebarTabs(s:Workspace) {
  return visibleTabs(s);
}
export function favoriteTarget(s: Workspace, url: string) {
  return findFavorite(s,url);
}
export const paneTitle = (url: string) =>
  url === "bend://start" ? "New tab" : documentFor(url).title;
export const tabTitle = (t: Tab) => paneTitle(urlOf(leaves(t.tree)[0]));
export function recent(s: Workspace) {
  const seen = new Set<string>();
  return [s.active, ...s.mru, ...s.tabs.map((t) => t.id)].flatMap((id) => {
    const t = s.tabs.find((t) => t.id === id);
    if (!t) return [];
    const u = urlOf(focused(t));
    if (seen.has(u)) return [];
    seen.add(u);
    return [t];
  });
}
function replace(t: Tree, id: string, fn: (x: Tree) => Tree): Tree {
  return replacingNode(t,id,fn) ?? t;
}
export function makeTab(id: string, p: Leaf): Tab {
  return { id, tree: p, focus: p.id, chat: false, messages: [] };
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
    tabs,
    active: "field",
    mru: ["field", "reading", "screen"],
    favorites: [atlas.url, "bend://log", "bend://guide", news.url],
    favoritePanes: {},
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
  | { type: "reset"; chapter: Chapter }
  | {
      type: "select" | "closeTab" | "focus" | "closePane" | "pin" | "pinPane";
      id: string;
    }
  | { type:"new";url:string;originPageID?:string;afterCurrent?:boolean;inBackground?:boolean }
  | {type:"reopenClosed"}|{type:"cancelEntry"}|{type:"clearZoom"}|{type:"toggleZoom";id:string}
  | {type:"openLocation";url:string;chosenQuery?:string}
  | { type: "openFavorite" | "clearSite"; url: string }
  | { type:"navigate"; url:string; chosenQuery?:string }
  | { type: "favorite"; url: string; pane?: string; add?: boolean }
  | { type: "duplicate"; id: string }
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
  if(a.type==='new' && a.inBackground){const page=next.tabs.find(t=>!s.tabs.some(old=>old.id===t.id));return page?{...next,history:recordVisit(next.history,a.url,paneTitle(a.url),a.at)}:next}
  const page=focused(activeTab(next));
  if(a.type==="openLocation" || a.type==="navigate" || a.type==="split" || a.type==="new" ||
     (a.type==="openFavorite" && next.tabs.length>s.tabs.length) ||
     ((a.type==="back" || a.type==="forward") && page.id===focused(activeTab(s)).id && page.cursor!==focused(activeTab(s)).cursor)) {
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
  const edit = (tab: Tab) => ({
    ...s,
    tabs: s.tabs.map((x) => (x.id === tab.id ? tab : x)),
  });
  const select = (state: Workspace, id: string) => ({
    ...state,
    active: id,
    mru: [id, ...state.mru.filter((k) => k !== id)],
  });
  const finishTransfer = (tabs: Tab[], active: string) => select({
    ...s, tabs, serial:s.serial+1,
    mru:s.mru.filter(id=>tabs.some(tab=>tab.id===id)),
  },active);
  switch (a.type) {
    case "reset":
      return initial(a.chapter);
    case "select":
      return s.tabs.some((t) => t.id === a.id) ? select(s, a.id) : s;
    case "new": case "reopenClosed": case "cancelEntry": case "openLocation": return sessionTransaction(s,a);
    case "duplicate": {
      const index = s.tabs.findIndex((tab) => tab.id === a.id);
      if (index < 0) return s;
      const source = s.tabs[index],
        prefix = `dup-${s.serial + 1}-`;
      const clone = (tree: Tree): Tree =>
        "axis" in tree
          ? {
              ...tree,
              id: prefix + tree.id,
              a: clone(tree.a),
              b: clone(tree.b),
            }
          : leaf(prefix + tree.id, urlOf(tree));
      const copy: Tab = {
        ...source,
        id: prefix,
        tree: clone(source.tree),
        focus: prefix + source.focus,
        chat: false,
        messages: [],
      };
      return select(
        {
          ...s,
          serial: s.serial + 1,
          tabs: [
            ...s.tabs.slice(0, index + 1),
            copy,
            ...s.tabs.slice(index + 1),
          ],
        },
        prefix,
      );
    }
    case "clearSite": {
      return {...s,history:clearSiteHistory(s.history,a.url)};
    }
    case "pin": case "pinPane": return sessionTransaction(s,{type:a.type,id:a.id});
    case "closeTab": return sessionTransaction(s,{type:a.type,id:a.id});
    case "clearZoom": return {...s,zooms:{...s.zooms,[t.id]:null}};
    case "focus": case "toggleZoom": return sessionTransaction(s,{type:a.type,id:a.id});
    case "navigate": {
      const next = edit({
        ...t,
        tree: replace(t.tree, p.id, () => ({
          ...p,
          history: [...p.history.slice(0, p.cursor + 1), a.url],
          cursor: p.cursor + 1,
        })),
      });
      return next;
    }
    case "back": return sessionTransaction(s,{type:"back"});
    case "forward":
      return edit({
        ...t,
        tree: replace(t.tree, p.id, () => ({
          ...p,
          cursor: Math.max(
            0,
            Math.min(
              p.history.length - 1,
              p.cursor + 1,
            ),
          ),
        })),
      });
    case "split": return sessionTransaction(s,a);
    case "closePane":
      return sessionTransaction(s,{type:"closePane",id:a.id});
    case "detach": {
      const owner = s.tabs.find((tab) =>
        leaves(tab.tree).some((x) => x.id === a.id),
      );
      if (!owner) return s;
      if (owner && !('axis' in owner.tree) && a.anchor)
        return reducer(s,{type:"reorder",kind:"tab",from:owner.id,to:a.anchor,after:!!a.after});
      return sessionTransaction(s,a);
    }
    case "separate": {
      let next = s,
        first = "";
      for (const id of a.ids) {
        const moved = reducer(
          { ...next, active: t.id },
          { type: "detach", id },
        );
        if (moved.active !== t.id) {
          next = moved;
          first ||= moved.active;
        }
      }
      return first ? select(next, first) : s;
    }
    case "resize":
      return a.base === t.tree ? edit({ ...t, tree: a.next }) : s;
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
    case "favorite": return sessionTransaction(s,a);
    case "openFavorite":
      return s.favorites.includes(a.url)?sessionTransaction(s,{type:"openFavorite",url:a.url}):sessionTransaction(s,{type:"new",url:a.url});
    case "reorder": return sessionTransaction(s,a);
    case "joinTabs": return sessionTransaction(s,a);
    case "movePane": {
      // In-tab movement belongs to PaneLayout; cross-tab movement to BrowserSession.
      const owner=s.tabs.find(t=>leaves(t.tree).some(p=>p.id===a.from));
      if (!owner || !leaves(owner.tree).some(p=>p.id===a.to)) return sessionTransaction(s,a);
      const moving=leaves(owner.tree).find(p=>p.id===a.from)!, rest=remove(owner.tree,a.from);
      const tree=rest && inserting(rest,moving,a.to,a.edge,`split-${s.serial+1}`);
      return tree ? finishTransfer(s.tabs.map(t=>t===owner?{...t,tree,focus:moving.id}:t),owner.id) : s;
    }
    case "ask": {
      const text = a.text.trim();
      if (!text) return s;
      const pages = leaves(t.tree).map((p) => documentFor(urlOf(p))),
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
