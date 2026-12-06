import {
  splitting, removing as remove, replacingNode, inserting, joinRoot, remainingFocus,
  keepSourceTab, detachIndex, detachedSelection, transferSelection, joinSelection, type Edge,
} from "./generated/pane-ops";
import { atlas, documentFor, film, journal, library, news } from "./catalog";
import native from "./generated/actions.json";
import { clearSiteHistory, emptyHistory, recordChoice, recordVisit, type History } from "./history";
export type Axis = "horizontal" | "vertical";
export type Leaf = {
  id: string;
  history: string[];
  cursor: number;
  pinned?: boolean;
  pinnedURL?: string;
};
export type Tree =
  | Leaf
  | { id: string; axis: Axis; ratio: number; isAutomatic?: boolean; a: Tree; b: Tree };
export type Tab = {
  id: string;
  tree: Tree;
  focus: string;
  chat: boolean;
  messages: { role: "user" | "assistant"; text: string; url?: string }[];
};
export type Workspace = {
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
export const tabPinned = (t: Tab) => leaves(t.tree).some((p) => p.pinned);
function pinTree(tree: Tree, pinned: boolean): Tree {
  return "axis" in tree
    ? { ...tree, a: pinTree(tree.a, pinned), b: pinTree(tree.b, pinned) }
    : { ...tree, pinned, pinnedURL:pinned ? tree.pinnedURL ?? urlOf(tree) : undefined };
}
export const urlOf = (p: Leaf) => p.history[p.cursor];
export const focused = (t: Tab) =>
  leaves(t.tree).find((p) => p.id === t.focus)!;
export const activeTab = (s: Workspace) =>
  s.tabs.find((t) => t.id === s.active)!;
export function sidebarTabs(s:Workspace) {
  const represented=new Set(s.favorites.map(url=>s.favoritePanes[url]));
  return s.tabs.filter(t=>!leaves(t.tree).some(p=>represented.has(p.id)));
}
export function favoriteTarget(s: Workspace, url: string) {
  let fallback;
  for (const tab of s.tabs)
    for (const pane of leaves(tab.tree)) {
      if (pane.id === s.favoritePanes[url]) return { tab, pane };
      if (!fallback && urlOf(pane) === url) fallback = { tab, pane };
    }
  return fallback;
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
// The caller has already located the page. A null source is removed from the tab list.
function withoutPane(tab: Tab, id: string): Tab | null {
  if (!keepSourceTab(leaves(tab.tree).length)) return null;
  const tree = remove(tab.tree,id)!;
  return {...tab, tree, focus:remainingFocus(tab.focus,id,tree)};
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
  | { type: "new" | "openFavorite" | "clearSite"; url: string }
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
  const page=focused(activeTab(next));
  if(a.type==="navigate" || a.type==="split" || a.type==="new" ||
     (a.type==="openFavorite" && next.tabs.length>s.tabs.length) ||
     ((a.type==="back" || a.type==="forward") && page.cursor!==focused(activeTab(s)).cursor)) {
    const url=urlOf(page);
    const history=a.type==="navigate" && a.chosenQuery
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
  const newTab = (page: Leaf, state = s) => {
    const id = `tab-${s.serial + 1}`;
    return select(
      {
        ...state,
        serial: s.serial + 1,
        tabs: [...state.tabs, makeTab(id, page)],
      },
      id,
    );
  };
  const finishTransfer = (tabs: Tab[], active: string) => select({
    ...s, tabs, serial:s.serial+1,
    mru:s.mru.filter(id=>tabs.some(tab=>tab.id===id)),
  },active);
  switch (a.type) {
    case "reset":
      return initial(a.chapter);
    case "select":
      return s.tabs.some((t) => t.id === a.id) ? select(s, a.id) : s;
    case "new":
      return newTab(leaf(`p-${s.serial + 1}`, a.url));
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
    case "pin": {
      const v = s.tabs.find((t) => t.id === a.id);
      return v ? edit({ ...v, tree: pinTree(v.tree, !tabPinned(v)) }) : s;
    }
    case "pinPane":
      return edit({
        ...t,
        tree: replace(t.tree, a.id, (node) =>
          "axis" in node ? node : pinTree(node, !node.pinned),
        ),
      });
    case "closeTab": {
      const doomed = s.tabs.find((t) => t.id === a.id);
      if (!doomed || tabPinned(doomed)) return s;
      const tabs = s.tabs.filter((x) => x !== doomed),
        mru = s.mru.filter((id) => id !== doomed.id);
      const next = { ...s, tabs, mru };
      return tabs.length
        ? select(next, t.id === doomed.id ? (mru[0] ?? tabs[0].id) : t.id)
        : newTab(leaf(`p-${s.serial + 1}`, "bend://start"), next);
    }
    case "focus":
      return leaves(t.tree).some((x) => x.id === a.id)
        ? edit({ ...t, focus: a.id })
        : s;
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
    case "back":
    case "forward":
      return edit({
        ...t,
        tree: replace(t.tree, p.id, () => ({
          ...p,
          cursor: Math.max(
            0,
            Math.min(
              p.history.length - 1,
              p.cursor + (a.type === "back" ? -1 : 1),
            ),
          ),
        })),
      });
    case "split": {
      const n = s.serial + 1,
        added = leaf(`p-${n}`, a.url);
      return {
        ...edit({
          ...t,
          focus: added.id,
          tree: splitting(t.tree,p.id,added,a.axis,`split-${n}`),
        }),
        serial: n,
      };
    }
    case "closePane": {
      const page = leaves(t.tree).find(p=>p.id===a.id);
      if (!page || page.pinned) return s;
      const rest = withoutPane(t,a.id);
      return rest ? edit(rest) : reducer(s, { type:"closeTab", id:t.id });
    }
    case "detach": {
      const owner = s.tabs.find((tab) =>
        leaves(tab.tree).some((x) => x.id === a.id),
      );
      if (!owner) return s;
      const anchor = s.tabs.findIndex(t=>t.id===a.anchor);
      if (a.anchor !== undefined && anchor < 0) return s;
      const rest = withoutPane(owner,a.id);
      // BrowserStore reorders an already detached tab only for an explicit slot.
      if (!rest) return a.anchor === undefined ? s :
        reducer(s,{type:"reorder",kind:"tab",from:owner.id,to:a.anchor,after:!!a.after});
      const part = leaves(owner.tree).find(p=>p.id===a.id)!;
      const tab = makeTab(`tab-${s.serial+1}`,part);
      const tabs = s.tabs.map(t=>t===owner ? rest : t);
      tabs.splice(anchor < 0 ? tabs.length : detachIndex(anchor,!!a.after),0,tab);
      return finishTransfer(tabs,detachedSelection(tab));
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
    case "favorite": {
      const favoritePanes = { ...s.favoritePanes };
      if (s.favorites.includes(a.url) && !a.add) {
        delete favoritePanes[a.url];
        return {
          ...s,
          favoritePanes,
          favorites: s.favorites.filter((u) => u !== a.url),
        };
      }
      if (!s.favorites.includes(a.url) && s.favorites.length >= native.favoriteLimit) return s;
      favoritePanes[a.url] = a.pane ?? p.id;
      return {
        ...s,
        favoritePanes,
        favorites: [...new Set([...s.favorites, a.url])],
      };
    }
    case "openFavorite": {
      const target = favoriteTarget(s, a.url);
      const next = target
        ? select(edit({ ...target.tab, focus: target.pane.id }), target.tab.id)
        : newTab(leaf(`p-${s.serial + 1}`, a.url));
      if (!s.favorites.includes(a.url)) return next;
      const id = activeTab(next).focus;
      const favoritePanes = Object.fromEntries(
        Object.entries(s.favoritePanes).filter(([, v]) => v !== id),
      );
      return { ...next, favoritePanes: { ...favoritePanes, [a.url]: id } };
    }
    case "reorder": {
      if (a.kind === "favorite")
        return { ...s, favorites: reorder(s.favorites, a.from, a.to, a.after) };
      const source = s.tabs.find((t) => t.id === a.from),
        dest = s.tabs.find((t) => t.id === a.to);
      return source && dest
        ? { ...s, tabs: reorder(s.tabs, source, dest, a.after) }
        : s;
    }
    case "joinTabs": {
      const source = s.tabs.find((t) => t.id === a.from),
        dest = s.tabs.find((t) => t.id === a.to);
      if (
        !source ||
        !dest ||
        source === dest ||
        (a.pane && !leaves(dest.tree).some((p) => p.id === a.pane))
      )
        return s;
      const serial = s.serial + 1, edge = a.edge ?? "right", splitID = `split-${serial}`;
      const tree = a.pane ? inserting(dest.tree,source.tree,a.pane,edge,splitID)
        : joinRoot({layout:dest.tree},{layout:source.tree},edge,splitID);
      if (!tree) return s;
      const {active,focus} = joinSelection(source,dest.id);
      return finishTransfer(s.tabs.filter(tab=>tab!==source)
        .map(tab=>tab===dest ? {...dest,tree,focus} : tab),active);
    }
    case "movePane": {
      const owner = s.tabs.find((t) =>
          leaves(t.tree).some((p) => p.id === a.from),
        ),
        dest = s.tabs.find((t) => leaves(t.tree).some((p) => p.id === a.to));
      if (!owner || !dest || a.from === a.to) return s;
      const moving = leaves(owner.tree).find((p) => p.id === a.from)!,
        rest = withoutPane(owner, a.from),
        n = s.serial + 1;
      const base = owner === dest ? rest?.tree : dest.tree;
      if (!base) return s;
      const tree = inserting(base,moving,a.to,a.edge,`split-${n}`);
      if (!tree) return s;
      const {active,focus} = transferSelection(moving.id,dest.id);
      const tabs = s.tabs.flatMap((v) =>
        v === dest
          ? [{ ...v, tree, focus }]
          : v === owner
            ? rest
              ? [rest]
              : []
            : [v],
      );
      return finishTransfer(tabs,active);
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
