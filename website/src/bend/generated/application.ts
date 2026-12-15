// Generated from unchanged native application, session and favorite declarations. Run npm run application:generate.
import { firstIndex, removeWhere, zip, equalSets, insertNew, compactMapEnumerated } from "../../macos/swiftCollections";
import type { WindowContext, DesktopHost, MenuTarget, LaunchHost, RestoreTarget } from "../windowHost";
import type { NativeSession, NativeTab, SessionHost, StoreHost, LifecycleHost, ClosedItem, PageHandle, Favorite, NavigationRead, FavoriteRead, FavoriteHost, FavoriteTarget } from "../sessionBindings";
import { optionalMap } from "../../macos/swiftCollections";
export type TabCycle={order:string[];index:number};
import type {closeGroups} from "./sidebar-policy";
import type { Axis, Tree } from "../workspace";
import type { Edge } from "./pane-ops";

export function selectedSidebarFavorite(self: FavoriteRead, tab: NativeTab): Favorite | null {
  {
    const focused = favoriteForTab(self, tab);
    if (focused != null && favoriteTarget(self, focused.id)?.tab.id === tab.id) {
      return focused;
    }
  }
  {
    const represented = sidebarFavorite(self, tab);
    if (represented != null) {
      return represented;
    }
  }
  return self.favorites.find(($0) => favoriteTarget(self, $0.id)?.page.id === tab.focusedPane) ?? null;
}

export function sidebarTabs(self: FavoriteRead): NativeTab[] {
  return self.session.workspaces.flatMap(v => v.tabs).filter(($0) => sidebarFavorite(self, $0) == null);
}

export function sidebarFavorite(self: FavoriteRead, tab: NativeTab): Favorite | null {
  for (const page of tab.pages) {
    {
      const id = page.favoriteID;
      if (id != null && favoriteTarget(self, id)?.tab.id === tab.id) {
        return self.favorites.find(($0) => $0.id === id) ?? null;
      }
    }
  }
  return null;
}

export function favoritePage(self: FavoriteRead, tab: NativeTab): PageHandle | null {
  return tab.pages.find(($0) => $0.id === tab.focusedPane) ?? null;
}

export function favoriteForTab(self: FavoriteRead, tab: NativeTab): Favorite | null {
  const page = favoritePage(self, tab);
  if (!(page != null)) { return null; }
  return self.favorites.find(($0) => $0.id === page.favoriteID) ?? null;
}

export function canFavorite(self: FavoriteRead, tab: NativeTab): boolean {
  if (!(!(self.isPrivate))) { return false; }
  const page = favoritePage(self, tab);
  if (!(page != null)) { return false; }
  if (!(favoriteForTab(self, tab) == null)) { return false; }
  if (!(self.websiteURL(page.address) != null)) { return false; }
  return self.favorites.length < self.limit || self.favorites.some(($0) => $0.address === page.address);
}

export function addFavorite(self: FavoriteHost, tabID: string, address: string | null = null, googleAccountEmail: null = null): string|null {
  if (!(!(self.isPrivate))) { return null; }
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === tabID);
  if (!(tab != null)) { return null; }
  const page = favoritePage(self, tab);
  if (!(page != null)) { return null; }
  {
    const existing = favoriteForTab(self, tab);
    if (existing != null) {
      return existing.id;
    }
  }
  const address$local = address ?? page.address;
  if (!(self.websiteURL(address$local) != null)) { return null; }
  if (!(self.favorites.length < self.limit || self.favorites.some(($0) => $0.address === address$local))) { return null; }
  let favorite: Favorite;
  {
    const existing = self.favorites.find(($0) => $0.address === address$local);
    if (existing != null) {
      favorite = existing;
    } else {
      const pageTitle = self.existingController(page.id)?.title ?? tab.title;
      const title = (pageTitle.length === 0) || pageTitle === "New tab" ? URL.parse(page.address)?.host ?? page.address : pageTitle;
      let created = self.createFavorite(address$local, title);
      created.googleAccountEmail = googleAccountEmail;
      favorite = created;
      self.preferencesStore.session.favorites = self.favorites.concat([favorite]);
      self.preferencesStore.saveSoon();
    }
  }
  associateFavorite(self, favorite.id, page.id);
  self.refreshFavoriteIcon(page.id);
  return favorite.id;
}

export function removeFavorite(self: FavoriteHost, id: string): void {
  if (!(!(self.isPrivate))) { return; }
  self.preferencesStore.session.favorites = self.favorites.filter(($0) => $0.id !== id);
  self.preferencesStore.saveSoon();
}

export function favoriteTarget(self: FavoriteRead, id: string): FavoriteTarget | null {
  const favorite = self.favorites.find(($0) => $0.id === id);
  if (!(favorite != null)) { return null; }
  const tabs = self.session.workspaces.flatMap(v => v.tabs);
  for (const tab of tabs) {
    {
      const page = tab.pages.find(($0) => $0.favoriteID === id);
      if (page != null) {
        return {tab:tab,page:page};
      }
    }
  }
  for (const tab of tabs) {
    {
      const page = tab.pages.find(($0) => $0.address === favorite.address);
      if (page != null) {
        return {tab:tab,page:page};
      }
    }
  }
  return null;
}

export function associateFavorite(self: FavoriteHost, id: string, pageID: string): void {
  for (const tab of self.session.workspaces.flatMap(v => v.tabs)) {
    if (!(tab.pages.some(($0) => $0.id === pageID || $0.favoriteID === id))) continue;
    self.editTab(tab.id, (tab) => {
      for (const index of tab.pages.keys()) {
        if (tab.pages[index].id === pageID) {
          tab.pages[index].favoriteID = id;
        } else {
          if (tab.pages[index].favoriteID === id) {
            tab.pages[index].favoriteID = null;
          }
        }
      }
    });
  }
}

export function openFavorite(self: FavoriteHost, id: string): void {
  const favorite = self.favorites.find(($0) => $0.id === id);
  if (!(favorite != null)) { return; }
  {
    const target = favoriteTarget(self, id);
    if (target != null) {
      associateFavorite(self, id, target.page.id);
      self.select(target.tab.id);
      self.focus(target.page.id);
    } else {
      self.newTab(favorite.launchAddress);
      self.editTab(self.selectedTab.id, (tab) => {
        tab.title = favorite.title;
        tab.pages[0].favoriteID = id;
      });
    }
  }
}

export function moveFavorite(self: FavoriteHost, id: string, target: string): boolean {
  let ordered = self.favorites.slice();
  if (!(id !== target)) { return false; }
  const from = firstIndex(ordered, ($0) => $0.id === id);
  if (!(from != null)) { return false; }
  const to = firstIndex(ordered, ($0) => $0.id === target);
  if (!(to != null)) { return false; }
  const moved = ordered.splice(from, 1)[0];
  ordered.splice(to, 0, moved);
  self.preferencesStore.session.favorites = ordered;
  self.preferencesStore.saveSoon();
  return true;
}

export function openLocation(self: FavoriteHost, input: string, pageID: string): boolean {
  const page = self.selectedTab.pages.find(($0) => $0.id === pageID);
  if (!(page != null)) { return false; }
  const destination = self.resolve(input);
  if (!(destination != null)) { return false; }
  {
    const favorite = self.favorites.find(($0) => $0.id === page.favoriteID);
    if (favorite != null && !(self.sameOrigin(URL.parse(favorite.address), destination))) {
      self.newTab(destination.href, true);
    } else {
      self.focus(pageID);
      self.finishInitialAddressEntry(pageID);
      self.controller(page).navigate(input);
    }
  }
  return true;
}

export function main(self: LaunchHost): void {
  const app = self.application;
  self.applyInputPreferences();
  const delegate = self.delegate();
  app.delegate = delegate;
  app.setActivationPolicy("regular");
  (() => app.run())();
}

export function cycleStep(self: NativeSession, cycle: TabCycle|null, order: string[], step: number): TabCycle|null {
  const frozen = cycle?.order ?? order;
  if (!(frozen.length > 1)) { return null; }
  const index = ((cycle?.index ?? 0) + step + frozen.length) % frozen.length;
  return {order:frozen,index:index};
}

export function highlightCycle(self: NativeSession, cycle: TabCycle|null, index: number): TabCycle|null {
  if (!(cycle != null)) { return cycle; }
  if (!(index >= 0)) { return cycle; }
  if (!(index < cycle.order.length)) { return cycle; }
  return {order:cycle.order,index:index};
}

export function reconcileCycle(self: NativeSession, cycle: TabCycle|null): TabCycle|null {
  if (!(cycle != null)) { return null; }
  const available = new Set(self.workspaces.flatMap(v => v.tabs).map(v => v.id));
  const order = cycle.order.filter(($0) => available.has($0));
  if (order.length === cycle.order.length) {
    return cycle;
  }
  if (!(order.length > 1)) { return null; }
  const target = cycle.order[cycle.index];
  const index = firstIndex(order, ($0) => $0 === target) ?? Math.min(cycle.index, order.length - 1);
  return {order:order,index:index};
}

export function finishCycle(self: NativeSession, cycle: TabCycle|null, commit: boolean): string|null {
  if (!(commit)) { return null; }
  if (!(cycle != null)) { return null; }
  const target = cycle.order[cycle.index];
  if (!(self.workspaces.some(($0) => $0.tabs.some(($0) => $0.id === target)))) { return null; }
  return target;
}

export function selectExistingTab(self: NativeSession, id: string): boolean {
  if (!(self.workspaces.some(($0) => $0.tabs.some(($0) => $0.id === id)))) { return false; }
  self.selectedTab = id;
  return true;
}

export function selectionHistory(self: NativeSession, previous: string[]): string[] {
  const available = new Set(self.workspaces.flatMap(v => v.tabs).map(v => v.id));
  let ordered = previous.filter(($0) => available.has($0) && $0 !== self.selectedTab).slice();
  ordered.splice(0, 0, self.selectedTab);
  return ordered;
}

export function isValid(h: Pick<SessionHost,"paneIDs">, self: NativeSession): boolean {
  const tabs = self.workspaces.flatMap(v => v.tabs);
  const pages = tabs.flatMap(v => v.pages);
  return !((self.workspaces.length === 0)) && self.workspaces.every(($0) => !(($0.tabs.length === 0))) && new Set(self.workspaces.map(v => v.id)).size === self.workspaces.length && new Set(tabs.map(v => v.id)).size === tabs.length && new Set(pages.map(v => v.id)).size === pages.length && tabs.some(($0) => $0.id === self.selectedTab) && tabs.every(v => hasValidLayout(h,v));
}

export function transfersLastTab(h: SessionHost, self: NativeSession, original: NativeTab, paneID: string | null = null): boolean {
  return self.workspaces.flatMap(v => v.tabs).length === 1 && (paneID == null || original.pages.length === 1);
}

export function releaseWindowPayload(h: SessionHost, self: NativeSession, tabID: string, paneID: string | null = null): boolean {
  const wi = firstIndex(self.workspaces, ($0) => $0.tabs.some(($0) => $0.id === tabID));
  if (!(wi != null)) { return false; }
  const ti = firstIndex(self.workspaces[wi].tabs, ($0) => $0.id === tabID);
  if (!(ti != null)) { return false; }
  const original = self.workspaces[wi].tabs[ti];
  {
    if (paneID != null) {
      if (!(original.pages.some(($0) => $0.id === paneID))) { return false; }
      if (original.pages.length > 1) {
        removePaneForTransfer(h, self.workspaces[wi].tabs[ti], paneID);
        return true;
      }
    }
  }
  self.workspaces[wi].tabs.splice(ti, 1)[0];
  if ((self.workspaces[wi].tabs.length === 0)) {
    self.workspaces[wi].tabs.push(h.tab());
  }
  if (self.selectedTab === tabID) {
    self.selectedTab = self.workspaces[wi].tabs[Math.min(ti, self.workspaces[wi].tabs.length - 1)].id;
  }
  return true;
}

export function acceptsWindowPayload(h: SessionHost, self: NativeSession, incoming: NativeTab): boolean {
  const movedIDs = new Set(incoming.pages.map(v => v.id));
  return !(self.workspaces.flatMap(v => v.tabs).some((tab) => tab.id === incoming.id || tab.pages.some(($0) => movedIDs.has($0.id))));
}

export function installInBlankWindow(h: SessionHost, self: NativeSession, incoming: NativeTab, liveAddress: string | null = null): boolean {
  if (!(self.workspaces.length === 1)) { return false; }
  if (!(self.workspaces[0].tabs.length === 1)) { return false; }
  const blank = self.workspaces[0].tabs[0];
  if (!(blank != null)) { return false; }
  if (!(!(isPinned(blank)))) { return false; }
  if (!(blank.pages.length === 1)) { return false; }
  if (!(blank.pages[0].address === "bend://start")) { return false; }
  if (!((liveAddress ?? "bend://start") === "bend://start")) { return false; }
  self.workspaces[0].tabs = [incoming];
  self.selectedTab = incoming.id;
  return true;
}

export function transferPane(h: SessionHost, self: NativeSession, source: string, sourceTabID: string, target: string, targetTabID: string, edge: Edge): boolean {
  if (!(sourceTabID !== targetTabID)) { return false; }
  const sourceTab = self.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === sourceTabID);
  if (!(sourceTab != null)) { return false; }
  const page = sourceTab.pages.find(($0) => $0.id === source);
  if (!(page != null)) { return false; }
  const wi = firstIndex(self.workspaces, ($0) => $0.tabs.some(($0) => $0.id === targetTabID));
  if (!(wi != null)) { return false; }
  const ti = firstIndex(self.workspaces[wi].tabs, ($0) => $0.id === targetTabID);
  if (!(ti != null)) { return false; }
  const layout = h.inserting(self.workspaces[wi].tabs[ti].layout, source, target, edge);
  if (!(layout != null)) { return false; }
  self.workspaces[wi].tabs[ti].layout = layout;
  self.workspaces[wi].tabs[ti].pages.push(page);
  self.workspaces[wi].tabs[ti].focusedPane = source;
  removeTransferredPane(h, self, source, sourceTabID);
  self.selectedTab = targetTabID;
  return true;
}

export function detachPane(h: SessionHost, self: NativeSession, source: string, sourceTabID: string, workspaceID: string, title: string, anchor: string | null = null, after: boolean = false): string | null {
  const sourceTab = self.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === sourceTabID);
  if (!(sourceTab != null)) { return null; }
  const page = sourceTab.pages.find(($0) => $0.id === source);
  if (!(page != null)) { return null; }
  const wi = firstIndex(self.workspaces, ($0) => $0.id === workspaceID);
  if (!(wi != null)) { return null; }
  if (!(sourceTab.pages.length > 1 || !(self.workspaces[wi].tabs.some(($0) => $0.id === sourceTabID)))) { return null; }
  const tab = h.tab(title, [page]);
  {
    if (anchor != null) {
      const index = firstIndex(self.workspaces[wi].tabs, ($0) => $0.id === anchor);
      if (!(index != null)) { return null; }
      self.workspaces[wi].tabs.splice(index + (after ? 1 : 0), 0, tab);
    } else {
      self.workspaces[wi].tabs.push(tab);
    }
  }
  removeTransferredPane(h, self, source, sourceTabID);
  self.selectedTab = tab.id;
  return tab.id;
}

export function joinTabs(h: SessionHost, self: NativeSession, sourceID: string, destinationID: string, target: string | null = null, edge: Edge = "right"): boolean {
  if (!(sourceID !== destinationID)) { return false; }
  const source = self.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === sourceID);
  if (!(source != null)) { return false; }
  const sourceWorkspace = firstIndex(self.workspaces, ($0) => $0.tabs.some(($0) => $0.id === sourceID));
  if (!(sourceWorkspace != null)) { return false; }
  const wi = firstIndex(self.workspaces, ($0) => $0.tabs.some(($0) => $0.id === destinationID));
  if (!(wi != null)) { return false; }
  const ti = firstIndex(self.workspaces[wi].tabs, ($0) => $0.id === destinationID);
  if (!(ti != null)) { return false; }
  const destination = self.workspaces[wi].tabs[ti];
  let layout: Tree;
  {
    if (target != null) {
      const inserted = h.inserting(destination.layout, source.layout, target, edge);
      if (!(inserted != null)) { return false; }
      layout = inserted;
    } else {
      layout = {id:h.uuid(), axis:h.axis(edge), ratio:0.5, a:h.isBefore(edge) ? source.layout : destination.layout, b:h.isBefore(edge) ? destination.layout : source.layout};
    }
  }
  self.workspaces[wi].tabs[ti].layout = layout;
  self.workspaces[wi].tabs[ti].pages.push(...source.pages);
  if (self.workspaces[wi].tabs[ti].commandClickPaneID == null) {
    self.workspaces[wi].tabs[ti].commandClickPaneID = source.commandClickPaneID;
  }
  self.workspaces[wi].tabs[ti].focusedPane = source.focusedPane;
  removeWhere(self.workspaces[sourceWorkspace].tabs, ($0) => $0.id === sourceID);
  if ((self.workspaces[sourceWorkspace].tabs.length === 0)) {
    self.workspaces[sourceWorkspace].tabs.push(h.tab());
  }
  self.selectedTab = destinationID;
  return true;
}

export function removeTransferredPane(h: SessionHost, self: NativeSession, source: string, tabID: string): void {
  const wi = firstIndex(self.workspaces, ($0) => $0.tabs.some(($0) => $0.id === tabID));
  if (!(wi != null)) { return; }
  const ti = firstIndex(self.workspaces[wi].tabs, ($0) => $0.id === tabID);
  if (!(ti != null)) { return; }
  if (self.workspaces[wi].tabs[ti].pages.length > 1) {
    removePaneForTransfer(h, self.workspaces[wi].tabs[ti], source);
  } else {
    self.workspaces[wi].tabs.splice(ti, 1)[0];
    if ((self.workspaces[wi].tabs.length === 0)) {
      self.workspaces[wi].tabs.push(h.tab());
    }
  }
}

export function isPanePinned(self: StoreHost, id: string): boolean {
  return self.session.workspaces.flatMap(v => v.tabs).flatMap(v => v.pages).find(($0) => $0.id === id)?.isPinned === true;
}

export function setPanePinned(self: StoreHost, id: string, pinned: boolean): void {
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.pages.some(($0) => $0.id === id));
  if (!(tab != null)) { return; }
  self.editTab(tab.id, (tab) => {
    {
      const index = firstIndex(tab.pages, ($0) => $0.id === id);
      if (index != null) {
        if (pinned && !(tab.pages[index].isPinned)) {
          tab.pages[index].pinnedAddress = self.existingController(id)?.address ?? tab.pages[index].address;
        } else {
          if (!(pinned)) {
            tab.pages[index].pinnedAddress = null;
          }
        }
        tab.pages[index].isPinned = pinned;
      }
    }
  });
}

export function setTabPinned(self: StoreHost, id: string, pinned: boolean): void {
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === id);
  if (!(tab != null)) { return; }
  for (const page of tab.pages) {
    setPanePinned(self, page.id, pinned);
  }
}

export function toggleTabPinned(self: StoreHost, id: string): void {
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === id);
  if (!(tab != null)) { return; }
  setTabPinned(self, id, !(isPinned(tab)));
}

export function linkPaneToCloseOnBack(self: NavigationRead, pageID: string): PageHandle | null {
  if (!(self.closeLinkPaneOnBack)) { return null; }
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.pages.some(($0) => $0.id === pageID));
  if (!(tab != null)) { return null; }
  if (!(tab.pages.length > 1)) { return null; }
  if (!(!(isPinned(tab)))) { return null; }
  const page = tab.pages.find(($0) => $0.id === pageID);
  if (!(page != null)) { return null; }
  if (!(!(page.isPinned))) { return null; }
  if (!(page.originPageID != null)) { return null; }
  return page;
}

export function linkTabToCloseOnBack(self: NavigationRead, pageID: string): NativeTab | null {
  if (!(self.closeLinkTabOnBack)) { return null; }
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.pages.some(($0) => $0.id === pageID));
  if (!(tab != null)) { return null; }
  if (!(tab.originTabID != null)) { return null; }
  if (!(tab.pages.length === 1)) { return null; }
  if (!(!(isPinned(tab)))) { return null; }
  return tab;
}

export function canCloseOnBack(self: NavigationRead, pageID: string): boolean {
  return linkPaneToCloseOnBack(self, pageID) != null || linkTabToCloseOnBack(self, pageID) != null;
}

export function canGoBack(self: NavigationRead, pageID: string): boolean {
  const controller = self.existingController(pageID);
  return (controller?.webView.canGoBack === true && controller?.backItemClosesPage !== true) || canCloseOnBack(self, pageID);
}

export function goBack(self: LifecycleHost, pageID: string): void {
  const controller = self.existingController(pageID);
  if (!(controller != null)) { return; }
  if (controller.backItemClosesPage) {
    closeOnBack(self, pageID);
  } else {
    if (controller.webView.canGoBack) {
      controller.webView.goBack();
    } else {
      closeOnBack(self, pageID);
    }
  }
}

export function closeOnBack(self: LifecycleHost, pageID: string): void {
  {
    const page = linkPaneToCloseOnBack(self, pageID);
    if (page != null) {
      closePage(self, pageID);
      {
        const origin = page.originPageID;
        if (origin != null) {
          focus(self, origin);
        }
      }
    } else {
      {
        const tab = linkTabToCloseOnBack(self, pageID);
        if (tab != null) {
          closeTab(self, tab.id);
        }
      }
    }
  }
}

export function previewPaneDrag(self: LifecycleHost, target: string): void {
  self.select(target);
  if (self.session.selectedTab === target) {
    self.zoomedPane = null;
  }
}

export function previewTabDrag(self: LifecycleHost, target: string, source: string): void {
  if (self.session.selectedTab !== target) {
    self.select(target);
  }
  if (self.session.selectedTab === target && target !== source) {
    self.zoomedPane = null;
  }
}

export function finishWindowRelease(self: Pick<LifecycleHost,"zoomedPanes"|"pendingAddressEntry">, tabID: string, ids: string[]): void {
  {
    const pendingAddressEntry = self.pendingAddressEntry;
    if (pendingAddressEntry != null && ids.includes(pendingAddressEntry.paneID)) {
      self.pendingAddressEntry = null;
    }
  }
  self.zoomedPanes[tabID] = null;
}

export function movePane(self: LifecycleHost, source: string, target: string, edge: Edge, tabID: string, sourceTabID: string | null = null): boolean {
  if (!(self.selectedTab.id === tabID)) { return false; }
  if (!(self.zoomedPane == null)) { return false; }
  {
    if (sourceTabID != null && sourceTabID !== tabID) {
      let next = self.copySession();
      if (!(transferPane(self.host, next, source, sourceTabID, target, tabID, edge))) { return false; }
      self.zoomedPanes[sourceTabID] = null;
      refreshTransferredTitles(self, next);
      self.session = next;
      self.saveSoon();
      self.paneMoveRevision += 1;
      return true;
    }
  }
  const layout = self.host.moving(self.selectedTab.layout, source, target, edge);
  if (!(layout != null)) { return false; }
  self.editTab(tabID, ($0) => {
    $0.layout = layout;
    $0.focusedPane = source;
  });
  self.paneMoveRevision += 1;
  return true;
}

export function movePaneToTab(self: LifecycleHost, source: string, sourceTabID: string, destinationID: string): boolean {
  let next = self.copySession();
  const destination = next.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === destinationID);
  if (!(destination != null)) { return false; }
  if (!(transferPane(self.host, next, source, sourceTabID, destination.focusedPane, destinationID, "right"))) { return false; }
  self.zoomedPanes[sourceTabID] = null;
  self.zoomedPanes[destinationID] = null;
  refreshTransferredTitles(self, next);
  self.session = next;
  self.saveSoon();
  self.paneMoveRevision += 1;
  return true;
}

export function storeDetachPane(self: LifecycleHost, source: string, sourceTabID: string, workspaceID: string, anchor: string | null = null, after: boolean = false): boolean {
  let next = self.copySession();
  {
    const tab = (anchor != null) ? next.workspaces.find(($0) => $0.id === workspaceID)?.tabs.find(($0) => $0.id === sourceTabID) : null;
    if (anchor != null && tab != null && tab.pages.length === 1 && tab.pages[0]?.id === source) {
      return reorderTab(self, sourceTabID, anchor, after);
    }
  }
  const title = self.browsers[source]?.title ?? self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === sourceTabID)?.title ?? "New tab";
  if (!(detachPane(self.host, next, source, sourceTabID, workspaceID, title, anchor, after) != null)) { return false; }
  self.zoomedPanes[sourceTabID] = null;
  refreshTransferredTitles(self, next);
  self.session = next;
  self.saveSoon();
  self.paneMoveRevision += 1;
  return true;
}

export function separatePanes(self: LifecycleHost, ids: string[], tabID: string): void {
  const workspace = self.session.workspaces.find(($0) => $0.tabs.some(($0) => $0.id === tabID));
  if (!(workspace != null)) { return; }
  let next = self.copySession();
  let firstDestination: string | null = null;
  for (const id of ids) {
    const title = self.browsers[id]?.title ?? "New tab";
    {
      const destination = detachPane(self.host, next, id, tabID, workspace.id, title);
      if (destination != null) {
        if (firstDestination == null) {
          firstDestination = destination;
        }
      }
    }
  }
  if (!(firstDestination != null)) { return; }
  next.selectedTab = firstDestination;
  refreshTransferredTitles(self, next);
  self.zoomedPanes[tabID] = null;
  self.session = next;
  self.paneMoveRevision += 1;
  self.saveSoon();
}

export function refreshTransferredTitles(self: LifecycleHost, next: NativeSession): void {
  for (const wi of next.workspaces.keys()) {
    for (const ti of next.workspaces[wi].tabs.keys()) {
      {
        const first = next.workspaces[wi].tabs[ti].pages[0];
        const title = (first != null) ? self.browsers[first.id]?.title : null;
        if (first != null && title != null) {
          next.workspaces[wi].tabs[ti].title = title;
        }
      }
    }
  }
}

export function closeTargets(self: Pick<LifecycleHost,"sidebarTabs">, group: keyof typeof closeGroups, anchor: string): string[] {
  const tabs = self.sidebarTabs;
  const index = firstIndex(tabs, ($0) => $0.id === anchor);
  if (!(index != null)) { return []; }
  return compactMapEnumerated(tabs, (position,tab) => {
    if (!(!(isPinned(tab)))) { return null; }
    switch (group) {
    case "others": return position !== index ? tab.id : null;
    case "above": return position < index ? tab.id : null;
    case "below": return position > index ? tab.id : null;
    }
  });
}

export function closeTabs(self: LifecycleHost, group: keyof typeof closeGroups, anchor: string): void {
  const targets = closeTargets(self, group, anchor);
  if (targets.includes(self.session.selectedTab)) {
    self.select(anchor);
  }
  for (const id of targets.slice().reverse()) {
    closeTab(self, id);
  }
}

export function showChangelog(self: LifecycleHost): void {
  showPageOrNewTab(self, "bend://log");
}

export function showHistory(self: LifecycleHost): void {
  showPageOrNewTab(self, "bend://history");
}

export function showChatHistory(self: LifecycleHost): void {
  if (!(!(self.isPrivate))) { return; }
  showPageOrNewTab(self, "bend://chats");
}

export function showPageOrNewTab(self: LifecycleHost, address: string): void {
  for (const tab of self.session.workspaces.flatMap(v => v.tabs)) {
    {
      const page = tab.pages.find(($0) => $0.address === address);
      if (page != null) {
        self.select(tab.id);
        focus(self, page.id);
        return;
      }
    }
  }
  newTab(self, undefined, address);
}

export function recentTabOrder(self: Pick<StoreHost,"session"|"existingController"> & {recentTabs:string[]}): string[] {
  const tabs = self.session.workspaces.flatMap(v => v.tabs);
  const byID = Object.fromEntries(tabs.map(($0) => [$0.id,$0] as const));
  const selected = self.session.selectedTab;
  let seenTabs = new Set<string>();
  let seenAddresses = new Set<string>();
  return ([selected].concat(self.recentTabs, tabs.map(v => v.id))).filter((id) => {
    if (!(insertNew(seenTabs, id))) { return false; }
    const tab = byID[id];
    if (!(tab != null)) { return false; }
    const page = tab.pages.find(($0) => $0.id === tab.focusedPane);
    if (!(page != null)) { return false; }
    const address = self.existingController(page.id)?.address ?? page.address;
    return insertNew(seenAddresses, address);
  });
}

export function pinnedReturnAddress(self: Pick<StoreHost,"session"|"existingController">, id: string): string | null {
  const page = self.session.workspaces.flatMap(v => v.tabs).flatMap(v => v.pages).find(($0) => $0.id === id);
  if (!(page != null)) { return null; }
  if (!(page.isPinned)) { return null; }
  const address = page.pinnedAddress;
  if (!(address != null)) { return null; }
  if (!((self.existingController(id)?.address ?? page.address) !== address)) { return null; }
  return address;
}

export function returnToPinnedURL(self: LifecycleHost, id: string): void {
  const address = pinnedReturnAddress(self, id);
  if (!(address != null)) { return; }
  const page = self.selectedTab.pages.find(($0) => $0.id === id);
  if (!(page != null)) { return; }
  focus(self, id);
  self.controller(page).navigate(address);
}

export function openPane(self: LifecycleHost, address: string, source: string, fromMainFrame: boolean = true): void {
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.pages.some(($0) => $0.id === source));
  if (!(tab != null)) { return; }
  self.select(tab.id);
  self.zoomedPane = null;
  self.editTab(tab.id, ($0) => {
    split(self.host, $0, "horizontal", source, address);
    const destination = $0.focusedPane;
    {
      const index = firstIndex($0.pages, ($0) => $0.id === destination);
      if (index != null) {
        $0.pages[index].originPageID = source;
      }
    }
    if (fromMainFrame) {
      self.linkOpeners[$0.focusedPane] = source;
    }
  });
}

export function duplicateTab(self: LifecycleHost, id: string): void {
  const wi = firstIndex(self.session.workspaces, ($0) => $0.tabs.some(($0) => $0.id === id));
  if (!(wi != null)) { return; }
  const ti = firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.id === id);
  if (!(ti != null)) { return; }
  const source = self.session.workspaces[wi].tabs[ti];
  if (!(hasValidLayout(self.host, source))) { return; }
  const pages = source.pages.map(($0) => self.host.page(self.existingController($0.id)?.address ?? $0.address));
  const ids = Object.fromEntries(zip(source.pages.map(v => v.id), pages.map(v => v.id)));
  const layout = self.host.remapping(source.layout, new Map(Object.entries(ids)));
  if (!(layout != null)) { return; }
  const focus = ids[source.focusedPane];
  if (!(focus != null)) { return; }
  let tab = self.host.tab(source.title, pages);
  tab.layout = layout;
  tab.focusedPane = focus;
  tab.commandClickPaneID = optionalMap(source.commandClickPaneID, ($0) => ids[$0]);
  self.session.workspaces[wi].tabs.splice(ti + 1, 0, tab);
  self.pendingAddressEntry = null;
  self.select(tab.id);
}

export function focus(self: LifecycleHost, id: string): void {
  if (!(self.selectedTab.focusedPane !== id)) { return; }
  if (!(self.selectedTab.pages.some(($0) => $0.id === id))) { return; }
  {
    const zoomedPane = self.zoomedPane;
    if (zoomedPane != null && zoomedPane !== id) {
      self.zoomedPane = null;
    }
  }
  self.editTab(self.selectedTab.id, ($0) => $0.focusedPane = id);
}

export function toggleZoom(self: LifecycleHost, id: string): void {
  focus(self, id);
  self.zoomedPane = self.zoomedPane === id ? null : id;
}

export function storeSplit(self: LifecycleHost, axis: Axis): void {
  const previousPaneID = self.selectedTab.focusedPane;
  const previousZoom = self.zoomedPane;
  self.zoomedPane = null;
  self.editTab(self.selectedTab.id, ($0) => split(self.host, $0, axis));
  self.pendingAddressEntry = {tabID:self.selectedTab.id, paneID:self.selectedTab.focusedPane, kind:{type:"pane",previous:previousPaneID}, previousZoom:previousZoom};
  self.requestAddress();
}

export function finishInitialAddressEntry(self: LifecycleHost, paneID: string): void {
  if (self.pendingAddressEntry?.paneID === paneID) {
    self.pendingAddressEntry = null;
  }
}

export function cancelInitialAddressEntry(self: LifecycleHost, paneID: string): boolean {
  const pending = self.pendingAddressEntry;
  if (!(pending != null)) { return false; }
  if (!(pending.paneID === paneID)) { return false; }
  if (!(self.session.selectedTab === pending.tabID)) { return false; }
  const wi = firstIndex(self.session.workspaces, ($0) => $0.tabs.some(($0) => $0.id === pending.tabID));
  if (!(wi != null)) { return false; }
  const ti = firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.id === pending.tabID);
  if (!(ti != null)) { return false; }
  const tab = self.session.workspaces[wi].tabs[ti];
  const page = tab.pages.find(($0) => $0.id === paneID);
  if (!(page != null)) { return false; }
  if (!(!(page.isPinned))) { return false; }
  if (!(page.address === "bend://start")) { return false; }
  if (!((self.browsers[paneID]?.address ?? "bend://start") === "bend://start")) { return false; }
  switch (pending.kind.type) {
  case "tab": {
    if (!(tab.pages.length === 1)) { return false; }
    if (!(self.session.workspaces[wi].tabs.length > 1)) { return false; }
    break;
  }
  case "pane": {
    if (!(tab.pages.length > 1)) { return false; }
    break;
  }
  }
  self.pendingAddressEntry = null;
  self.removeController(paneID);
  switch (pending.kind.type) {
  case "tab": {
    const previousTabID = pending.kind.previous;
    self.zoomedPanes[tab.id] = null;
    self.session.workspaces[wi].tabs.splice(ti, 1)[0];
    const previous = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === previousTabID);
    self.select(previous?.id ?? self.session.workspaces[wi].tabs[Math.min(ti, self.session.workspaces[wi].tabs.length - 1)].id);
    break;
  }
  case "pane": {
    const previousPaneID = pending.kind.previous;
    self.editTab(tab.id, ($0) => {
      closePane(self.host, $0, paneID);
      if ($0.pages.some(($0) => $0.id === previousPaneID)) {
        $0.focusedPane = previousPaneID;
      }
    });
    break;
  }
  }
  {
    const zoom = pending.previousZoom;
    if (zoom != null && self.selectedTab.pages.some(($0) => $0.id === zoom)) {
      self.zoomedPane = zoom;
    }
  }
  return true;
}

export function newTab(self: LifecycleHost, workspace: string | null = null, address: string = "bend://start", linkOpener: string | null = null, originPageID: string | null = null, closeIfDownload: false = false, afterCurrent: boolean = false, inBackground: boolean = false, popupView: string | null = null): void {
  const address$local = self.canonicalAddress(address);
  const previousTabID = self.session.selectedTab;
  const index = firstIndex(self.session.workspaces, ($0) => $0.id === workspace) ?? firstIndex(self.session.workspaces, ($0) => $0.tabs.some(($0) => $0.id === self.session.selectedTab)) ?? 0;
  const title = address$local === "bend://start" ? "New tab" : self.nativePageTitle(address$local) ?? "New tab";
  let tab = self.host.tab(title, [self.host.page(address$local)]);
  {
    const source = originPageID ?? linkOpener;
    if (source != null) {
      tab.pages[0].originPageID = source;
      tab.originTabID = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.pages.some(($0) => $0.id === source))?.id;
    }
  }
  {
    if (linkOpener != null) {
      self.linkOpeners[tab.pages[0].id] = linkOpener;
    }
  }
  const insertion = afterCurrent ? optionalMap(firstIndex(self.session.workspaces[index].tabs, ($0) => $0.id === previousTabID), ($0) => $0 + 1) : null;
  self.session.workspaces[index].tabs.splice(insertion ?? self.session.workspaces[index].tabs.length, 0, tab);
  {
    if (popupView != null) {
      void self.controller(tab.pages[0], popupView);
    }
  }
  if (inBackground) {
    self.saveSoon();
  } else {
    self.select(tab.id);
    self.pendingAddressEntry = address$local === "bend://start" ? {tabID:tab.id, paneID:tab.pages[0].id, kind:{type:"tab",previous:previousTabID}, previousZoom:null} : null;
    if (address$local === "bend://start") {
      self.requestAddress();
    }
  }
  if (inBackground) {
    void self.controller(tab.pages[0]);
  }
}

export function closeTab(self: LifecycleHost, id: string): void {
  const tab = self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === id);
  if (!(tab != null)) { return; }
  if (!(!(isPinned(tab)))) { self.blocked([id,null] as const);
  return; }
  self.zoomedPanes[id] = null;
  if (self.pendingAddressEntry?.tabID === id) {
    self.pendingAddressEntry = null;
  }
  for (const wi of self.session.workspaces.keys()) {
    const ti = firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.id === id);
    if (!(ti != null)) { continue; }
    const closed = self.snapshot(self.session.workspaces[wi].tabs[ti]);
    const states = self.closedPaneStates(closed.pages.map(v => v.id));
    for (const page of closed.pages) {
      self.removeController(page.id);
    }
    self.session.workspaces[wi].tabs.splice(ti, 1)[0];
    const needsReplacement = (self.session.workspaces[wi].tabs.length === 0);
    if (needsReplacement) {
      self.session.workspaces[wi].tabs.push(self.host.tab());
    }
    rememberClosed(self, {tab:closed, workspaceID:self.session.workspaces[wi].id, tabIndex:ti, paneID:null, replacementID:needsReplacement ? self.session.workspaces[wi].tabs[0].id : null, paneStates:states});
    if (self.session.selectedTab === id) {
      const origin = optionalMap(closed.originTabID, (origin) => self.session.workspaces.flatMap(v => v.tabs).find(($0) => $0.id === origin)?.id);
      self.select(origin ?? self.session.workspaces[wi].tabs[Math.min(ti, self.session.workspaces[wi].tabs.length - 1)].id);
    }
    if (needsReplacement && self.session.selectedTab === self.session.workspaces[wi].tabs[0].id) {
      self.requestAddress();
    }
    self.saveSoon();
    return;
  }
}

export function closePage(self: LifecycleHost, id: string): void {
  const wi = firstIndex(self.session.workspaces, ($0) => $0.tabs.some(($0) => $0.pages.some(($0) => $0.id === id)));
  if (!(wi != null)) { return; }
  const ti = firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.pages.some(($0) => $0.id === id));
  if (!(ti != null)) { return; }
  const tab = self.session.workspaces[wi].tabs[ti];
  if (!(tab.pages.find(($0) => $0.id === id)?.isPinned === false)) { return; }
  if (tab.pages.length === 1) {
    closeTab(self, tab.id);
    return;
  }
  rememberClosed(self, {tab:self.snapshot(tab), workspaceID:self.session.workspaces[wi].id, tabIndex:ti, paneID:id, replacementID:null, paneStates:self.closedPaneStates([id])});
  self.editTab(tab.id, ($0) => closePane(self.host, $0, id));
  if (self.zoomedPanes[tab.id] === id || tab.pages.length === 2) {
    self.zoomedPanes[tab.id] = null;
  }
  self.removeController(id);
}

export function rememberClosed(self: LifecycleHost, item: ClosedItem): void {
  self.closedItems.push(item);
  if (self.closedItems.length > 50) {
    self.closedItems.splice(0, self.closedItems.length - 50);
  }
}

export function reopenClosed(self: LifecycleHost): void {
  const item = self.closedItems.pop();
  if (!(item != null)) { return; }
  for (const [id, state] of item.paneStates) {
    self.sleepingPanes[id] = state;
  }
  const wi = firstIndex(self.session.workspaces, ($0) => $0.id === item.workspaceID) ?? 0;
  {
    const paneID = item.paneID;
    const pageIndex = (paneID != null) ? firstIndex(item.tab.pages, ($0) => $0.id === paneID) : null;
    if (paneID != null && pageIndex != null) {
      const page = item.tab.pages[pageIndex];
      {
        const ti = firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.id === item.tab.id);
        if (ti != null) {
          let tab = self.session.workspaces[wi].tabs[ti];
          tab.layout = self.host.restoring(tab.layout, paneID, item.tab.layout) ?? self.host.splitting(tab.layout, tab.focusedPane, paneID, "horizontal");
          tab.pages.splice(Math.min(pageIndex, tab.pages.length), 0, page);
          tab.focusedPane = paneID;
          if (tab.commandClickPaneID == null && item.tab.commandClickPaneID === paneID) {
            tab.commandClickPaneID = paneID;
          }
          self.session.workspaces[wi].tabs[ti] = tab;
        } else {
          let tab = self.host.tab(item.tab.title, [page]);
          tab.id = item.tab.id;
          if (item.tab.commandClickPaneID === paneID) {
            tab.commandClickPaneID = paneID;
          }
          self.session.workspaces[wi].tabs.splice(Math.min(item.tabIndex, self.session.workspaces[wi].tabs.length), 0, tab);
        }
      }
    } else {
      {
        const replacementID = item.replacementID;
        const index = (replacementID != null) ? firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.id === replacementID) : null;
        if (replacementID != null && index != null) {
          const replacement = self.session.workspaces[wi].tabs[index];
          if (!(isPinned(replacement)) && replacement.pages.length === 1 && replacement.pages[0].address === "bend://start" && (self.browsers[replacement.pages[0].id]?.address ?? "bend://start") === "bend://start") {
            self.removeController(replacement.pages[0].id);
            self.session.workspaces[wi].tabs.splice(index, 1)[0];
          }
        }
      }
      self.session.workspaces[wi].tabs.splice(Math.min(item.tabIndex, self.session.workspaces[wi].tabs.length), 0, item.tab);
    }
  }
  self.select(item.tab.id);
  self.zoomedPane = null;
}

export function reorderTab(self: LifecycleHost, source: string, target: string, after: boolean): boolean {
  if (!(source !== target)) { return false; }
  const wi = firstIndex(self.session.workspaces, ($0) => $0.tabs.some(($0) => $0.id === source));
  if (!(wi != null)) { return false; }
  const sourceIndex = firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.id === source);
  if (!(sourceIndex != null)) { return false; }
  const targetIndex = firstIndex(self.session.workspaces[wi].tabs, ($0) => $0.id === target);
  if (!(targetIndex != null)) { return false; }
  let destination = targetIndex + (after ? 1 : 0);
  if (sourceIndex < destination) {
    destination -= 1;
  }
  if (!(sourceIndex !== destination)) { return false; }
  let tabs = self.session.workspaces[wi].tabs.slice();
  const tab = tabs.splice(sourceIndex, 1)[0];
  tabs.splice(destination, 0, tab);
  self.session.workspaces[wi].tabs = tabs;
  self.saveSoon();
  return true;
}

export function windowPayload(h: SessionHost, self: NativeTab, paneID: string | null = null, liveTitle: string | null = null): NativeTab|null {
  {
    if (paneID != null) {
      const page = self.pages.find(($0) => $0.id === paneID);
      if (!(page != null)) { return null; }
      return h.tab(liveTitle ?? self.title, [page]);
    }
  }
  return self;
}

export function hasValidLayout(h: Pick<SessionHost,"paneIDs">, self: NativeTab): boolean {
  const paneIDs = h.paneIDs(self.layout);
  const pageIDs = new Set(self.pages.map(v => v.id));
  return !((self.pages.length === 0)) && pageIDs.size === self.pages.length && paneIDs.length === self.pages.length && equalSets(new Set(paneIDs), pageIDs) && pageIDs.has(self.focusedPane);
}

export function isPinned(self: Pick<NativeTab,"pages">): boolean {
  return self.pages.some(($0) => $0.isPinned);
}

export function split(h: SessionHost, self: NativeTab, axis: Axis, source: string | null = null, address: string = "bend://start"): void {
  const source$local = source ?? self.focusedPane;
  if (!(self.pages.some(($0) => $0.id === source$local))) { return; }
  const page = h.page(address);
  self.layout = h.splitting(self.layout, source$local, page.id, axis);
  self.pages.push(page);
  self.focusedPane = page.id;
}

export function closePane(h: SessionHost, self: NativeTab, id: string): void {
  if (!(self.pages.find(($0) => $0.id === id)?.isPinned === false)) { return; }
  removePaneForTransfer(h, self, id);
}

export function removePaneForTransfer(h: SessionHost, self: NativeTab, id: string): void {
  const next = h.removing(self.layout, id);
  if (!(next != null)) { return; }
  self.layout = next;
  removeWhere(self.pages, ($0) => $0.id === id);
  if (self.commandClickPaneID === id || self.pages.length === 1) {
    self.commandClickPaneID = null;
  }
  if (self.focusedPane === id) {
    self.focusedPane = h.paneIDs(next)[0];
  }
}

export function newWindow(self: DesktopHost, show: boolean = true): WindowContext {
  const result = self.create({id:self.uuid(),fresh:true,show:show});
  self.save();
  if (show) {
    result.store.requestAddress();
  }
  return result;
}

export function active(self: DesktopHost): WindowContext | undefined {
  return self.windows.find(($0) => $0.window.isKeyWindow) ?? self.lastActive ?? self.windows.at(-1);
}

export function windowShouldClose(self: {store:{session:{workspaces:{tabs:{isPinned:boolean}[]}[]}}}, sender: unknown): boolean {
  return !(self.store.session.workspaces.flatMap(v => v.tabs).some(($0) => $0.isPinned));
}

export function menu_newWindow(self: MenuTarget): void {
  self.browserWindows.newWindow();
}

export function menu_newTab(self: MenuTarget): void {
  self.store.newTab();
}

export function menu_openLocation(self: MenuTarget): void {
  self.store.requestAddress();
}

export function menu_splitRight(self: MenuTarget): void {
  self.store.split("horizontal");
}

export function menu_splitBelow(self: MenuTarget): void {
  self.store.split("vertical");
}

export function menu_closeTab(self: MenuTarget): void {
  self.store.closeTab(self.store.selectedTab.id);
}

export function menu_zoomPane(self: MenuTarget): void {
  self.store.toggleZoom(self.store.selectedTab.focusedPane);
}

export function restoreBrowserWindows(self: RestoreTarget, show: boolean = true): void {
  self.browserWindows.restore(show);
  self.browserWindowsReady = true;
  self.openPendingExternalURLs(show);
}
