import type {
  PageHandle,
  NativeTab,
  FavoriteRead,
  FavoriteHost,
  StoreHost,
  LifecycleHost,
  SessionHost,
} from "./sessionBindings";
import { linkTabBack, linkPaneBack, originSchemes } from "./generated/navigation-policy";
import { favoriteSchemes } from "./generated/sidebar-policy";
import { aliases } from "./generated/address-policy";
import catalog from "./generated/actions.json";
import {
  axis,
  isBefore,
  inserting,
  removing,
  splitting,
  restoring,
  replacingNode,
} from "./generated/pane-ops";
import {
  joinTabs,
  transferPane,
  detachPane,
  split,
  storeSplit,
  focus,
  toggleZoom,
  cancelInitialAddressEntry,
  finishInitialAddressEntry,
  newTab,
  closeTab,
  closePage,
  reopenClosed,
  goBack,
  canGoBack,
  sidebarTabs as nativeSidebar,
  canFavorite,
  addFavorite,
  removeFavorite,
  reorderTab,
  openLocation,
  openFavorite,
  moveFavorite,
  favoriteTarget,
  setPanePinned,
  toggleTabPinned,
  isPanePinned,
  isPinned,
} from "./generated/application";
import {
  leaves,
  leaf,
  makeTab,
  urlOf,
  paneTitle,
  type Tab,
  type Leaf,
  type Tree,
  type Workspace,
  type Action,
} from "./workspace";

// Own the mutable arrays for the duration of a Swift transaction. Layouts are
// persistent trees and their leaves are existing page handles, never cloned.
const handle = (leaf: Leaf): PageHandle => ({
  id: leaf.id,
  isPinned: !!leaf.pinned,
  originPageID: leaf.originPageID,
  leaf,
  address: urlOf(leaf),
  pinnedAddress: leaf.pinnedURL ?? null,
});
function nativeView(s: Workspace) {
  const associations = new Map(s.favorites.map((url) => [s.favoritePanes[url], url]));
  const tabs: NativeTab[] = s.tabs.map((t) => ({
    web: t,
    title: paneTitle(urlOf(leaves(t.tree)[0])),
    originTabID: t.originTabID,
    id: t.id,
    layout: t.tree,
    pages: leaves(t.tree).map((p) => ({ ...handle(p), favoriteID: associations.get(p.id) })),
    focusedPane: t.focus,
    commandClickPaneID: t.commandClickPaneID ?? null,
  }));
  return {
    isPrivate: false,
    limit: catalog.favoriteLimit,
    websiteURL: (address: string) => {
      const u = URL.parse(address);
      return u &&
        !u.username &&
        !u.password &&
        u.hostname &&
        favoriteSchemes.includes(u.protocol.slice(0, -1))
        ? u
        : null;
    },
    session: { workspaces: [{ id: "workspace", tabs }], selectedTab: s.active },
    favorites: s.favorites.map((url) => ({ id: url, address: url, launchAddress: url, title: url })),
  };
}
const readViews = new WeakMap<Workspace, FavoriteRead>();
function readView(s: Workspace) {
  let view = readViews.get(s);
  if (!view) {
    view = nativeView(s);
    readViews.set(s, view);
  }
  return view;
}
export const visibleTabs = (s: Workspace) => nativeSidebar(readView(s)).map((t) => t.web!);
export function mayFavorite(s: Workspace, id: string) {
  const view = readView(s),
    tab = view.session.workspaces[0].tabs.find((t) => t.id === id);
  return !!tab && canFavorite(view, tab);
}
export function findFavorite(s: Workspace, url: string) {
  const target = favoriteTarget(readView(s), url);
  return target && { tab: target.tab.web!, pane: target.page.leaf };
}
export function canNavigateBack(s: Workspace, p: Leaf) {
  const view = readView(s);
  return canGoBack(
    {
      session: view.session,
      closeLinkTabOnBack: linkTabBack,
      closeLinkPaneOnBack: linkPaneBack,
      existingController: () => ({
        address: urlOf(p),
        backItemClosesPage: false,
        webView: { canGoBack: p.cursor > 0, goBack() {} },
      }),
    },
    p.id,
  );
}
export const isTabPinned = (tab: Tab) => isPinned({ pages: leaves(tab.tree).map(handle) });
export function sessionTransaction(
  s: Workspace,
  a:
    | Extract<Action, { type: "movePane" | "detach" | "joinTabs" | "split" }>
    | { type: "closePane" | "pin" | "pinPane" | "closeTab" | "focus" | "toggleZoom"; id: string }
    | { type: "back" }
    | Extract<
        Action,
        { type: "new" | "reopenClosed" | "cancelEntry" | "reorder" | "openLocation" | "favorite" }
      >
    | { type: "openFavorite"; url: string },
): Workspace {
  const original = new Map(s.tabs.map((t) => [t.id, t]));
  const view = nativeView(s),
    { session, favorites } = view,
    ws = session.workspaces[0],
    tabs = ws.tabs;
  const serial = s.serial + 1,
    pages = new Map(tabs.flatMap((t) => t.pages.map((p) => [p.id, p] as const)));
  const counters = new Map<string, number>();
  const id = (kind: string) => {
    const n = counters.get(kind) ?? 0;
    counters.set(kind, n + 1);
    return `${kind}-${serial}${n ? "-" + n : ""}`;
  };
  const page = (address: string) => {
    const p = handle(leaf(id("p"), address));
    pages.set(p.id, p);
    return p;
  };
  const host: SessionHost = {
    restoring: (tree, target, previous) =>
      restoring(tree, target, previous, pages.get(target)!.leaf, host.uuid()),
    uuid: () => id("split"),
    page,
    splitting: (tree, target, pageID, axis) =>
      splitting(tree, target, pages.get(pageID)!.leaf, axis, host.uuid()),
    axis,
    isBefore,
    removing,
    paneIDs: (t) => leaves(t).map((p) => p.id),
    tab: (_title, items = [page("bend://start")]) => {
      if (items.length !== 1) throw Error("Expected a single initial page");
      return {
        id: id("tab"),
        title: _title ?? paneTitle(items[0].address),
        pages: items,
        layout: items[0].leaf,
        focusedPane: items[0].id,
        commandClickPaneID: null,
      };
    },
    inserting: (layout, source, target, edge) =>
      inserting(
        layout,
        typeof source === "string" ? pages.get(source)!.leaf : source,
        target,
        edge,
        host.uuid(),
      ),
  };
  const owner = (page: string) => tabs.find((t) => t.pages.some((p) => p.id === page))?.id;
  if (a.type === "pin" || a.type === "pinPane") {
    let modified = false;
    const store: StoreHost = {
      session,
      existingController: (id) => pages.get(id),
      editTab: (id, change) => {
        const t = tabs.find((t) => t.id === id);
        if (t) change(t);
      },
    };
    if (a.type === "pin") toggleTabPinned(store, a.id);
    else setPanePinned(store, a.id, !isPanePinned(store, a.id));
    const next = s.tabs.map((tab, i) => {
      let tree = tab.tree;
      for (const p of tabs[i].pages)
        if (p.isPinned !== !!p.leaf.pinned || p.pinnedAddress !== (p.leaf.pinnedURL ?? null)) {
          tree = replacingNode(tree, p.id, () => ({
            ...p.leaf,
            pinned: p.isPinned,
            pinnedURL: p.pinnedAddress ?? undefined,
          }))!;
        }
      if (tree === tab.tree) return tab;
      modified = true;
      return { ...tab, tree };
    });
    return modified ? { ...s, tabs: next } : s;
  }
  let association = s.favoritePanes,
    applied,
    closedItems = s.closedItems,
    request = s.addressRequest;
  const zooms = { ...s.zooms };
  let pending = s.pendingEntry ?? null;
  const lifecycle =
    a.type === "focus" ||
    a.type === "toggleZoom" ||
    a.type === "cancelEntry" ||
    (a.type === "split" && a.url === "bend://start") ||
    a.type === "favorite" ||
    a.type === "back" ||
    a.type === "new" ||
    a.type === "closeTab" ||
    a.type === "closePane" ||
    a.type === "reopenClosed" ||
    a.type === "openFavorite" ||
    a.type === "openLocation" ||
    a.type === "reorder";
  if (lifecycle) {
    closedItems = [...(closedItems ?? [])];
    const browsers = Object.fromEntries(pages),
      sleepingPanes: Record<string, Leaf> = {};
    const store: LifecycleHost = {
      host,
      session,
      closedItems,
      browsers,
      sleepingPanes,
      linkOpeners: {},
      get selectedTab() {
        return tabs.find((t) => t.id === session.selectedTab)!;
      },
      get pendingAddressEntry() {
        return pending;
      },
      set pendingAddressEntry(value) {
        pending = value;
      },
      zoomedPanes: zooms,
      get zoomedPane() {
        return zooms[session.selectedTab] ?? null;
      },
      set zoomedPane(value) {
        zooms[session.selectedTab] = value;
      },
      closeLinkPaneOnBack: linkPaneBack,
      closeLinkTabOnBack: linkTabBack,
      focus: (id) => focus(store, id),
      existingController: (id) => {
        const p = browsers[id];
        return (
          p && {
            address: p.address,
            backItemClosesPage: false,
            webView: {
              canGoBack: p.leaf.cursor > 0,
              goBack() {
                const t = tabs.find((t) => t.pages.some((p) => p.id === id))!;
                p.leaf = { ...p.leaf, cursor: p.leaf.cursor - 1 };
                p.address = urlOf(p.leaf);
                t.layout = replacingNode(t.layout, id, () => p.leaf)!;
              },
            },
          }
        );
      },
      controller: (p) => p,
      canonicalAddress: (url) => aliases[url] ?? url,
      nativePageTitle: (url) => catalog.nativePages.find((p) => p.url === url)?.title,
      editTab: (id, change) => {
        const i = tabs.findIndex((t) => t.id === id);
        if (i >= 0) {
          const t = { ...tabs[i], pages: [...tabs[i].pages] };
          change(t);
          tabs[i] = t;
        }
      },
      snapshot: (t) => ({ ...t, pages: [...t.pages] }),
      closedPaneStates: (ids) => ids.map((id) => [id, pages.get(id)!.leaf]),
      removeController: (id) => {
        delete browsers[id];
      },
      select: (id) => {
        session.selectedTab = id;
      },
      requestAddress: () => {
        request = (request ?? 0) + 1;
      },
      blocked: () => {},
      saveSoon: () => {},
    };
    const depth = closedItems.length;
    if (
      a.type === "favorite" ||
      a.type === "openFavorite" ||
      a.type === "openLocation" ||
      a.type === "reorder"
    ) {
      const prefs = { session: { favorites }, saveSoon: store.saveSoon };
      const fh: FavoriteHost = {
        ...view,
        createFavorite: (url, title) => ({ id: url, address: url, launchAddress: url, title }),
        existingController: (id) =>
          pages.has(id) ? { title: paneTitle(pages.get(id)!.address) } : undefined,
        refreshFavoriteIcon: () => {},
        get selectedTab() {
          return ws.tabs.find((t) => t.id === session.selectedTab)!;
        },
        preferencesStore: prefs,
        newTab: (url, after) => newTab(store, null, url, null, null, false, after),
        select: store.select,
        focus: store.focus,
        editTab: store.editTab,
        resolve: (url) => URL.parse(url),
        sameOrigin: (a, b) => !!a && originSchemes.includes(a.protocol.slice(0, -1)) && a.origin === b.origin,
        finishInitialAddressEntry: (id) => finishInitialAddressEntry(store, id),
        controller: (p) => ({
          navigate: (url) => {
            const updated = {
              ...p.leaf,
              history: [...p.leaf.history.slice(0, p.leaf.cursor + 1), url],
              cursor: p.leaf.cursor + 1,
            };
            fh.selectedTab.layout = replacingNode(fh.selectedTab.layout, p.id, () => updated)!;
            p.leaf = updated;
            p.address = url;
          },
        }),
      };
      if (a.type === "favorite") {
        const remove = s.favorites.includes(a.url) && !a.add;
        if (remove) removeFavorite(fh, a.url);
        else {
          const t = tabs.find((t) => t.pages.some((p) => p.id === (a.pane ?? fh.selectedTab.focusedPane)));
          if (!t) return s;
          if (!addFavorite(fh, t.id, a.url)) return s;
        }
        const listed = prefs.session.favorites.map((f) => f.id),
          favoritePanes = { ...s.favoritePanes };
        if (remove) delete favoritePanes[a.url];
        else
          for (const t of ws.tabs)
            for (const p of t.pages)
              if (p.favoriteID && listed.includes(p.favoriteID)) favoritePanes[p.favoriteID] = p.id;
        return { ...s, favorites: listed, favoritePanes };
      }
      if (a.type === "openFavorite") openFavorite(fh, a.url);
      if (a.type === "openLocation") openLocation(fh, a.url, fh.selectedTab.focusedPane);
      if (a.type === "reorder") {
        if (a.kind === "tab")
          return reorderTab(store, a.from, a.to, !!a.after) ? { ...s, tabs: ws.tabs.map((t) => t.web!) } : s;
        return moveFavorite(fh, a.from, a.to)
          ? { ...s, favorites: prefs.session.favorites.map((f) => f.id) }
          : s;
      }
      if (a.type === "openFavorite")
        association = Object.fromEntries(
          ws.tabs.flatMap((t) => t.pages.filter((p) => p.favoriteID).map((p) => [p.favoriteID!, p.id])),
        );
    }

    if (a.type === "new")
      newTab(store, null, a.url, null, a.originPageID, false, a.afterCurrent, a.inBackground);
    if (a.type === "focus") focus(store, a.id);
    if (a.type === "toggleZoom") toggleZoom(store, a.id);
    if (a.type === "split") storeSplit(store, a.axis);
    if (a.type === "cancelEntry" && !cancelInitialAddressEntry(store, store.selectedTab.focusedPane))
      return s;
    if (a.type === "back") goBack(store, tabs.find((t) => t.id === session.selectedTab)!.focusedPane);
    if (a.type === "closeTab") closeTab(store, a.id);
    if (a.type === "closePane") closePage(store, a.id);
    if (a.type === "reopenClosed") {
      const item = closedItems.at(-1);
      if (!item) return s;
      // Native layouts contain IDs, web layouts embed leaves. Use live values for surviving pages.
      for (const p of item.tab.pages) if (!pages.has(p.id)) pages.set(p.id, p);
      const rebind = (t: Tree): Tree =>
        "axis" in t ? { ...t, a: rebind(t.a), b: rebind(t.b) } : pages.get(t.id)!.leaf;
      closedItems[depth - 1] = { ...item, tab: { ...item.tab, layout: rebind(item.tab.layout) } };
      reopenClosed(store);
    }
    applied =
      pending !== (s.pendingEntry ?? null) ||
      zooms[session.selectedTab] !== s.zooms?.[session.selectedTab] ||
      association !== s.favoritePanes ||
      depth !== closedItems.length ||
      tabs.length !== s.tabs.length ||
      session.selectedTab !== s.active ||
      tabs.some((t) => original.get(t.id)?.tree !== t.layout || original.get(t.id)?.focus !== t.focusedPane);
  } else if (a.type === "split") {
    const t = tabs.find((t) => t.id === s.active)!,
      before = t.layout;
    split(host, t, a.axis, null, a.url);
    applied = before !== t.layout;
  } else if (a.type === "joinTabs") applied = joinTabs(host, session, a.from, a.to, a.pane, a.edge);
  else if (a.type === "detach")
    applied = detachPane(host, session, a.id, owner(a.id) ?? "", ws.id, "", a.anchor, a.after);
  else if (a.type === "movePane")
    applied = transferPane(host, session, a.from, owner(a.from) ?? "", a.to, owner(a.to) ?? "", a.edge);
  if (!applied) return s;
  const next = ws.tabs.map((t) => {
    if (t.originTabID)
      for (const page of t.pages)
        if (page.originPageID && page.originPageID !== page.leaf.originPageID) {
          t.layout = replacingNode(t.layout, page.id, () => ({
            ...page.leaf,
            originPageID: page.originPageID,
          }))!;
        }
    const prior = original.get(t.id) ?? t.web ?? makeTab(t.id, t.pages[0].leaf);
    return prior.originTabID === t.originTabID &&
      prior.tree === t.layout &&
      prior.focus === t.focusedPane &&
      (prior.commandClickPaneID ?? null) === t.commandClickPaneID
      ? prior
      : {
          ...prior,
          originTabID: t.originTabID,
          tree: t.layout,
          focus: t.focusedPane,
          commandClickPaneID: t.commandClickPaneID ?? undefined,
        };
  });
  if (a.type === "split")
    return { ...s, serial, tabs: next, pendingEntry: pending, zooms, addressRequest: request };
  return {
    ...s,
    pendingEntry: pending,
    zooms,
    favoritePanes: association,
    closedItems,
    addressRequest: request,
    serial: counters.size ? serial : s.serial,
    tabs: next,
    active: session.selectedTab,
    mru: [
      session.selectedTab,
      ...s.mru.filter((id) => id !== session.selectedTab && next.some((t) => t.id === id)),
    ],
  };
}
