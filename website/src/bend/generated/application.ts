// Generated from unchanged BrowseCore session, BrowserWindows and AppDelegate declarations. Run npm run application:generate.
import { firstIndex, removeWhere } from "../../macos/swiftCollections";
import type { WindowContext, DesktopHost, MenuTarget, LaunchHost, RestoreTarget } from "../windowHost";
import type { NativeSession, NativeTab, SessionHost, StoreHost } from "../sessionHost";
import type { Axis, Tree } from "../workspace";
import type { Edge } from "./pane-ops";

export function main(self: LaunchHost): void {
  const app = self.application;
  self.applyInputPreferences();
  const delegate = self.delegate();
  app.delegate = delegate;
  app.setActivationPolicy("regular");
  (() => app.run())();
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
  if (anchor != null) {
    const index = firstIndex(self.workspaces[wi].tabs, ($0) => $0.id === anchor);
    if (!(index != null)) { return null; }
    self.workspaces[wi].tabs.splice(index + (after ? 1 : 0), 0, tab);
  } else {
    self.workspaces[wi].tabs.push(tab);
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
  if (target != null) {
    const inserted = h.inserting(destination.layout, source.layout, target, edge);
    if (!(inserted != null)) { return false; }
    layout = inserted;
  } else {
    layout = {id:h.uuid(), axis:h.axis(edge), ratio:0.5, a:h.isBefore(edge) ? source.layout : destination.layout, b:h.isBefore(edge) ? destination.layout : source.layout};
  }
  self.workspaces[wi].tabs[ti].layout = layout;
  self.workspaces[wi].tabs[ti].pages.push(...source.pages);
  if (self.workspaces[wi].tabs[ti].commandClickPaneID === null) {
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
    self.workspaces[wi].tabs.splice(ti, 1);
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
