import { createDraft,finishDraft,current, isDraft, produce } from "immer";
import { aliases } from "./generated/address-policy";
import { isBuiltIn,replacesWebView,backClosesPage,linkTabBack, linkPaneBack, originSchemes } from "./generated/navigation-policy";
import { recentRow,favoriteSchemes } from "./generated/sidebar-policy";
import {recordChoice,recordVisit} from "./history";
import catalog from "./generated/actions.json";
import * as native from "./generated/application";
import {
  axis,
  isBefore,
  inserting,insertingID,moving,
  removing,
  restoring,
  splitting,
  remappingPanes,
} from "./generated/pane-ops";
import {
  activeTab,
  windowTabs,
  focused,
  leaves,
  leaf,
  makeTab,
  paneTitle,tabTitle,
  freshNavigation,navigationFor,
  favoriteRecord,
  type Action,
  type Leaf,
  type Tab,
  type Tree,
  type Workspace,
} from "./workspace";
import type { NativeSession,SessionHost, LifecycleHost, FavoriteHost } from "./sessionBindings";

function favoriteRead(s: Workspace) {
  return {
    session: s,
    favorites: s.favorites,
    isPrivate: false,
    limit: catalog.favoriteLimit,
    websiteURL: (address: string) => {
      const u = URL.parse(address);
      return u &&
        u.hostname &&
        !u.username &&
        !u.password &&
        favoriteSchemes.includes(u.protocol.slice(0, -1))
        ? u
        : null;
    },
  };
}
export const visibleTabs = (s: Workspace) => native.sidebarTabs(favoriteRead(s));
export const selectedFavorite=(s:Workspace)=>native.selectedSidebarFavorite(favoriteRead(s),activeTab(s))?.id;
export function mayFavorite(s: Workspace, id: string) {
  const t = windowTabs(s).find((t) => t.id === id);
  return !!t && native.canFavorite(favoriteRead(s), t);
}
export function findFavorite(s: Workspace, url: string) {
  const target = native.favoriteTarget(favoriteRead(s), url);
  return target && { tab: target.tab, pane: target.page };
}
export function isTabPinned(t: Tab) {
  return native.isPinned(t);
}
function controller(s: Workspace, p: Leaf, completed?:(url:string)=>void) {
  const nav = navigationFor(s, p);
  function move(cursor: number, history = nav.history) {
    p.address = history[cursor];
    s.navigation[p.id] = { ...nav,history,cursor };
    completed?.(p.address);
  }
  return {
    address: p.address,
    title: paneTitle(p.address),
    backItemClosesPage: backClosesPage(nav.closeMarker??null,nav.history[nav.cursor-1]??null),
    webView: { canGoBack: nav.cursor > 0, goBack: () => move(nav.cursor - 1) },
    forward: () => {
      if (nav.cursor + 1 < nav.history.length) move(nav.cursor + 1);
    },
    navigate: (url: string) => {
      const builtIn=isBuiltIn(URL.parse(url)?.protocol.slice(0,-1)??null);
      if(replacesWebView(false,isBuiltIn(URL.parse(p.address)?.protocol.slice(0,-1)??null),builtIn,false)){
        s.navigation[p.id]=freshNavigation(p.id,url,!!nav.seeded);p.address=url;completed?.(url);
      }else if(builtIn){
        // Only the displayed address changes; no WebKit item was loaded.
        p.address=url;
      }else move(nav.cursor + 1,[...nav.history.slice(0,nav.cursor+1),url]);
    },
  };
}
export function recent(s:Workspace){
  const byID=new Map(windowTabs(s).map(tab=>[tab.id,tab]));
  return native.recentTabOrder({session:s,recentTabs:s.mru,existingController:()=>undefined}).map(id=>byID.get(id)!);
}
export function recentRows(s:Workspace){
  const host=favoriteRead(s);
  const tabs=s.cycle?s.cycle.order.map(id=>windowTabs(s).find(t=>t.id===id)!):recent(s);
  return tabs.map(tab=>{const p=focused(tab);return {id:tab.id,...recentRow(tabTitle(tab),p,
    {address:p.address,isStartPage:p.address.startsWith('bend:')},tab.pages.length,native.sidebarFavorite(host,tab))}});
}
export const pinnedReturn=(s:Workspace,p:Leaf)=>native.pinnedReturnAddress({session:s,existingController:()=>p},p.id);
export function paneReturn(s:Workspace,p:Leaf) {
  const saved = p.isPinned ? p.pinnedAddress : s.favorites.find(f => f.id === p.favoriteID)?.address;
  return saved && saved.split("#", 1)[0] !== p.address.split("#", 1)[0] ? saved : null;
}
const backSettings = { closeLinkTabOnBack: linkTabBack, closeLinkPaneOnBack: linkPaneBack };
export function canNavigateBack(s: Workspace, p: Leaf) {
  return native.canGoBack({ ...backSettings, session: s, existingController: () => controller(s, p) }, p.id);
}

function makeSessionHost(id:(kind:string)=>string, completed?:(url:string)=>void):SessionHost {
    const host: SessionHost = {
      uuid: () => id("split"),
      axis,
      isBefore,
      moving:(tree,source,target,edge)=>moving(tree,source,target,edge,host.uuid()),
      removing,
      paneIDs: (t) => leaves(t).map((p) => p.id),
      page: (address) => {completed?.(address);return leaf(id("p"),address)},
      tab: (title, pages = [host.page("bend://start")]) => ({
        ...makeTab(id("tab"), pages[0], title),
        pages,
      }),
      restoring: (tree, target, previous) => restoring(tree, target, previous, { id: target }, host.uuid()),
      splitting: (tree, target, pageID, axis) => splitting(tree, target, { id: pageID }, axis, host.uuid()),
      inserting: (tree, source, target, edge) =>
        typeof source === "string" ? insertingID(tree,source,target,edge,host.uuid()) : inserting(tree,source,target,edge,host.uuid()),
      remapping: (tree, ids) => remappingPanes(tree, ids, host.uuid),
    };
    return host;
}
export function validWindowSession(s:NativeSession){return native.isValid({paneIDs:t=>leaves(t).map(p=>p.id)},s)}

// Stage both session trees before the window server writes the destination.
// IDs, next selection and layout come from Swift; the browser owns page history arrays.
export function partitionWindow(s:Workspace,id:string,pane?:string){
  const tab=windowTabs(s).find(t=>t.id===id);if(!tab)return null;
  const serial=s.serial+1,host=makeSessionHost(kind=>`${kind}-${serial}`);
  const page=tab.pages.find(p=>p.id===pane);
  const incoming=native.windowPayload(host,tab,pane,page?paneTitle(page.address):null);
  if(!incoming || !validWindowSession(s))return null;
  const movesWindow=native.transfersLastTab(host,s,tab,pane);
  const ids=new Set(incoming.pages.map(p=>p.id));
  const blank=makeTab('@blank',leaf('@blank-page','bend://start'));
  const destination:NativeSession={workspaces:[{id:'workspace',tabs:[blank]}],selectedTab:blank.id};
  if(!native.acceptsWindowPayload(host,destination,incoming)||!native.installInBlankWindow(host,destination,incoming))return null;
  const source=produce(s,draft=>{
    if(!native.releaseWindowPayload(host,draft,id,pane))throw Error('Missing transfer source');
    draft.serial=serial;
    native.finishWindowRelease({zoomedPanes:draft.zooms??(draft.zooms={}),
      get pendingAddressEntry(){return draft.pendingEntry??null},
      set pendingAddressEntry(entry){draft.pendingEntry=entry},
    },id,[...ids]);
    if(draft.cycle)draft.cycle=native.reconcileCycle(draft,draft.cycle);
    draft.mru=native.selectionHistory(draft,draft.mru);
    for(const key of ids)delete draft.navigation[key];
  });
  if(!validWindowSession(source)||!validWindowSession(destination))return null;
  const detached:Workspace={...s,...destination,cycle:null,serial,mru:native.selectionHistory(destination,[]),
    navigation:Object.fromEntries(Object.entries(s.navigation).filter(([key])=>ids.has(key))),
    zooms:{},closedItems:[],pendingEntry:null,addressRequest:undefined,player:false,inline:false};
  return movesWindow?{kind:'move' as const,detached}:{kind:'transfer' as const,source,detached};
}

// The generated mutating Swift methods operate on the same session React reads.
// Immer copies changed paths only; tree leaves are IDs, never copies of pages.
export function sessionTransaction(state: Workspace, a: Action & {at?:number}): Workspace {
  return produce(state, (s) => {
    const tabs = windowTabs(s),
      counters = new Map<string, number>();
    const owner = (id: string) => tabs.find((t) => t.pages.some((p) => p.id === id));
    const page = (id: string) => owner(id)?.pages.find((p) => p.id === id);
    const id = (kind: string) => {
      const n = counters.get(kind) ?? 0;
      counters.set(kind, n + 1);
      return `${kind}-${state.serial + 1}${n ? "-" + n : ""}`;
    };
    // Page creation and cursor movement deliver completed demo documents. UI
    // selection and rejected commands never reach either navigation binding.
    const completed=(url:string)=>{
      if(a.at===undefined)return;
      const history='chosenQuery' in a && a.chosenQuery?recordChoice(s.history,url,a.chosenQuery,a.at):s.history;
      s.history=recordVisit(history,url,paneTitle(url),a.at);
    };
    const host=makeSessionHost(id,completed);
    const store: LifecycleHost = {
      get sidebarTabs(){return visibleTabs(s)},
      isPrivate:false,
      host,
      get session():NativeSession{return s},
      set session(next:NativeSession){const committed=finishDraft(next);s.workspaces=committed.workspaces;s.selectedTab=committed.selectedTab},
      copySession:()=>createDraft({selectedTab:s.selectedTab,workspaces:current(s).workspaces}),
      paneMoveRevision:0, // React observes the committed session instead of the AppKit revision counter.
      ...backSettings,
      linkOpeners: {},
      get selectedTab() {
        return activeTab(s);
      },
      get closedItems() {
        return s.closedItems ?? (s.closedItems = []);
      },
      get zoomedPanes() {
        return s.zooms ?? (s.zooms = {});
      },
      get zoomedPane() {
        return s.zooms?.[s.selectedTab] ?? null;
      },
      set zoomedPane(v) {
        if (v !== this.zoomedPane) this.zoomedPanes[s.selectedTab] = v;
      },
      get pendingAddressEntry() {
        return s.pendingEntry ?? null;
      },
      set pendingAddressEntry(v) {
        s.pendingEntry = v;
      },
      get browsers() {
        return Object.fromEntries(tabs.flatMap((t) => t.pages.map((p) => [p.id, {address:p.address,title:paneTitle(p.address)}])));
      },
      sleepingPanes: s.navigation,
      controller: (p) => controller(s,p,completed),
      existingController: (id) => {
        const p = page(id);
        return p && controller(s, p,completed);
      },
      closedPaneStates: (ids) => ids.map((id) => [id, navigationFor(s, page(id)!)]),
      removeController: (id) => {
        delete s.navigation[id];
      },
      snapshot: (t) => (isDraft(t) ? current(t) : t),
      // Swift captures the pre-edit tab by value (e.g. closePage tests its old page count).
      editTab: (id, change) => {
        const i = tabs.findIndex((t) => t.id === id);
        if (i >= 0) {
          const t = { ...tabs[i], pages: tabs[i].pages.slice() };
          change(t);
          tabs[i] = t;
        }
      },
      focus: (id) => native.focus(store, id),
      select: (id) => {
        native.selectExistingTab(s,id);
      },
      requestAddress: () => {
        s.addressRequest = (s.addressRequest ?? 0) + 1;
      },
      canonicalAddress: (url) => aliases[url] ?? url,
      nativePageTitle: (url) => catalog.nativePages.find((p) => p.url === url)?.title,
      saveSoon() {},
      blocked() {},
    };
    const favorites: FavoriteHost = {
      ...favoriteRead(s),
      preferencesStore: { session: s, saveSoon() {} },
      createFavorite: favoriteRecord,
      get selectedTab() {
        return activeTab(s);
      },
      editTab: store.editTab,
      select: store.select,
      focus: store.focus,
      existingController: store.existingController,
      resolve: URL.parse.bind(URL),
      sameOrigin: (a, b) => !!a && originSchemes.includes(a.protocol.slice(0, -1)) && a.origin === b.origin,
      controller: store.controller,
      finishInitialAddressEntry: (id) => native.finishInitialAddressEntry(store, id),
      newTab: (url, after) => native.newTab(store, null, url, null, null, false, after),
      refreshFavoriteIcon() {},
    };
    switch (a.type) {
      case "new":
        native.newTab(store, null, a.url, null, a.originPageID, false, a.afterCurrent, a.inBackground);
        break;
      case "duplicate":
        native.duplicateTab(store, a.id);
        break;
      case "previewPaneDrag": native.previewPaneDrag(store,a.target);break;
      case "previewTabDrag": native.previewTabDrag(store,a.target,a.source);break;
      case "cycleStep": s.cycle=native.cycleStep(s,s.cycle??null,s.cycle?[]:recent(s).map(t=>t.id),a.step);break;
      case "cycleHighlight": s.cycle=native.highlightCycle(s,s.cycle??null,a.index);break;
      case "cycleFinish": {
        const target=native.finishCycle(s,s.cycle??null,a.commit);s.cycle=null;if(target)store.select(target);break;
      }
      case "select": store.select(a.id); break;
      case "focus":
        native.focus(store, a.id);
        break;
      case "toggleZoom":
        native.toggleZoom(store, a.id);
        break;
      case "cancelEntry":
        native.cancelInitialAddressEntry(store, activeTab(s).focusedPane);
        break;
      case "navigate":
        store.controller(focused(activeTab(s))).navigate(a.url);
        break;
      case "forward":
        controller(s, focused(activeTab(s)),completed).forward();
        break;
      case "back":
        native.goBack(store, activeTab(s).focusedPane);
        break;
      case "closePane":
        native.closePage(store, a.id);
        break;
      case "closeGroup":
        native.closeTabs(store,a.group,a.anchor);
        break;
      case "closeTab":
        native.closeTab(store, a.id);
        break;
      case "reopenClosed":
        if (s.closedItems?.length) native.reopenClosed(store);
        break;
      case "pin":
        native.toggleTabPinned(store, a.id);
        break;
      case "showHistory": case "showChatHistory": case "showChangelog":
        native[a.type](store);
        break;
      case "returnPinned":
        native.returnToPinnedURL(store,a.id);
        break;
      case "pinPane":
        native.setPanePinned(store, a.id, !native.isPanePinned(store, a.id));
        break;
      case "favorite": {
        if (s.favorites.some((f) => f.id === a.url) && !a.add) native.removeFavorite(favorites, a.url);
        else {
          const t = a.pane ? owner(a.pane) : activeTab(s);
          if (t) native.addFavorite(favorites, t.id, a.url);
        }
        break;
      }
      case "openFavorite":
        native.openFavorite(favorites, a.url);
        break;
      case "openLocation":
        native.openLocation(favorites, a.url, activeTab(s).focusedPane);
        break;
      case "reorder":
        if (a.kind === "tab") native.reorderTab(store, a.from, a.to, !!a.after);
        else native.moveFavorite(favorites, a.from, a.to);
        break;
      case "linkPane": native.openPane(store,a.url,a.source); break;
      case "split":
        if (a.url === "bend://start") native.storeSplit(store, a.axis);
        else native.split(host, activeTab(s), a.axis, null, a.url);
        break;
      case "joinTabs":
        if (!native.joinTabs(host, s, a.from, a.to, a.pane, a.edge)) return;
        break;
      case "detach":
        if (!native.storeDetachPane(store,a.id,owner(a.id)?.id??"",s.workspaces[0].id,a.anchor,a.after)) return;
        break;
      case "movePane":
        if (!native.movePane(store,a.from,a.to,a.edge,owner(a.to)?.id??"",owner(a.from)?.id)) return;
        break;
      case "movePaneToTab":
        if (!native.movePaneToTab(store,a.from,owner(a.from)?.id??"",a.tab)) return;
        break;
      case "separate":
        native.separatePanes(store,a.ids,s.selectedTab);
        break;
      default:
        throw Error(`Not a native transaction: ${a.type}`);
    }
    if (counters.size) {
      s.serial++;
      // A controller retains its marker if its opener disappears or ownership moves.
      for(const t of windowTabs(s))for(const p of t.pages){
        if(!s.navigation[p.id]){
          const navigation=navigationFor(s,p);
          if(navigation.seeded)s.navigation[p.id]=navigation;
        }
      }
    }
    if(s.cycle)s.cycle=native.reconcileCycle(s,s.cycle);
    const order=native.selectionHistory(s,s.mru);
    if(order.length!==s.mru.length || order.some((id,i)=>id!==s.mru[i]))s.mru=order;
  });
}
