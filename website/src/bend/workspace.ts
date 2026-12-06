import { atlas, documentFor, film, journal, library, news } from "./catalog";
import native from "./generated/actions.json";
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
  visited: string[];
};
export type Chapter = "workspace" | "panes" | "chat" | "media" | "keys";
type Edge = "left" | "right" | "top" | "bottom";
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
function pair(current: Tree, incoming: Tree, edge: Edge, serial: number): Tree {
  const before = edge === "left" || edge === "top";
  return {
    id: `split-${serial}`,
    axis: edge === "left" || edge === "right" ? "horizontal" : "vertical",
    ratio: 0.5,
    a: before ? incoming : current,
    b: before ? current : incoming,
  };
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
  return t.id === id
    ? fn(t)
    : "axis" in t
      ? { ...t, a: replace(t.a, id, fn), b: replace(t.b, id, fn) }
      : t;
}
function remove(t: Tree, id: string): Tree | null {
  if (t.id === id) return null;
  if (!("axis" in t)) return t;
  const a = remove(t.a, id),
    b = remove(t.b, id);
  return !a ? b : !b ? a : { ...t, a, b };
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
    visited: [journal.url, library.url, film.url],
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
  | { type: "new" | "navigate" | "openFavorite" | "clearSite"; url: string }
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
export function reducer(s: Workspace, a: Action): Workspace {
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
      const host = new URL(a.url).hostname;
      return {
        ...s,
        visited: s.visited.filter((u) => {
          const h = new URL(u).hostname;
          return h !== host && !h.endsWith("." + host);
        }),
      };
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
      return {
        ...next,
        visited: [a.url, ...s.visited.filter((u) => u !== a.url)],
      };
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
          tree: replace(t.tree, p.id, (x) => ({
            id: `split-${n}`,
            axis: a.axis,
            ratio: 0.5,
            a: x,
            b: added,
          })),
        }),
        serial: n,
      };
    }
    case "closePane": {
      if (leaves(t.tree).find((p) => p.id === a.id)?.pinned) return s;
      const tree = remove(t.tree, a.id);
      return tree
        ? edit({
            ...t,
            tree,
            focus: t.focus === a.id ? leaves(tree)[0].id : t.focus,
          })
        : reducer(s, { type: "closeTab", id: t.id });
    }
    case "detach": {
      const owner = s.tabs.find((tab) =>
        leaves(tab.tree).some((x) => x.id === a.id),
      );
      if (!owner) return s;
      const part = leaves(owner.tree).find((x) => x.id === a.id)!,
        tree = remove(owner.tree, a.id);
      const next = tree
        ? newTab(
            part,
            edit({
              ...owner,
              tree,
              focus: leaves(tree).some((p) => p.id === owner.focus)
                ? owner.focus
                : leaves(tree)[0].id,
            }),
          )
        : select(s, owner.id);
      const tab = activeTab(next),
        anchor = next.tabs.find((t) => t.id === a.anchor);
      return {
        ...next,
        tabs: anchor
          ? reorder(next.tabs, tab, anchor, a.after)
          : [...next.tabs.filter((t) => t !== tab), tab],
      };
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
      const serial = s.serial + 1,
        join = (node: Tree) =>
          pair(node, source.tree, a.edge ?? "right", serial);
      const tree = a.pane ? replace(dest.tree, a.pane, join) : join(dest.tree);
      return select(
        {
          ...s,
          serial,
          mru: s.mru.filter((id) => id !== source.id),
          tabs: s.tabs
            .filter((tab) => tab !== source)
            .map((tab) =>
              tab === dest ? { ...dest, tree, focus: source.focus } : tab,
            ),
        },
        dest.id,
      );
    }
    case "movePane": {
      const owner = s.tabs.find((t) =>
          leaves(t.tree).some((p) => p.id === a.from),
        ),
        dest = s.tabs.find((t) => leaves(t.tree).some((p) => p.id === a.to));
      if (!owner || !dest || a.from === a.to) return s;
      const moving = leaves(owner.tree).find((p) => p.id === a.from)!,
        rest = remove(owner.tree, a.from),
        n = s.serial + 1;
      const base = owner === dest ? rest : dest.tree;
      if (!base) return s;
      const tree = replace(base, a.to, (x) => pair(x, moving, a.edge, n));
      const tabs = s.tabs.flatMap((v) =>
        v === dest
          ? [{ ...v, tree, focus: moving.id }]
          : v === owner
            ? rest
              ? [{ ...v, tree: rest, focus: leaves(rest)[0].id }]
              : []
            : [v],
      );
      return select(
        {
          ...s,
          tabs,
          serial: n,
          mru: s.mru.filter((id) => tabs.some((v) => v.id === id)),
        },
        dest.id,
      );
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
