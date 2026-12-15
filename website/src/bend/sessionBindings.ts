// Host ABI for the native store. All imports here are erased in the browser build.
import type { Leaf, Tree, Tab, Axis, Navigation } from "./workspace";
import type { Edge, removing } from "./generated/pane-ops";

export type PageHandle = Leaf;
export type NativeTab = Tab;
export type NativeSession = { workspaces: { id: string; tabs: NativeTab[] }[]; selectedTab: string };
export type Favorite = {
  label?:string|null;
  googleAccountEmail?: null;
  id: string;
  address: string;
  launchAddress: string;
  title: string;
};
export type FavoriteTarget = { tab: NativeTab; page: PageHandle };
export type FavoriteRead = {
  isPrivate: boolean;
  limit: number;
  websiteURL: (address: string) => URL | null;
  favorites: Favorite[];
  session: NativeSession;
};
export type FavoriteHost = FavoriteRead & {
  createFavorite: (url: string, title: string) => Favorite;
  existingController: (id: string) => { title: string } | undefined;
  refreshFavoriteIcon: (id: string) => void;
  selectedTab: NativeTab;
  editTab: StoreHost["editTab"];
  select: (id: string) => void;
  focus: (id: string) => void;
  preferencesStore: { session: { favorites: Favorite[] }; saveSoon: () => void };
  newTab: (url: string, after?: boolean) => void;
  resolve: (url: string) => URL | null;
  sameOrigin: (a: URL | null, b: URL) => boolean;
  finishInitialAddressEntry: (id: string) => void;
  controller: (p: PageHandle) => { navigate: (url: string) => void };
};

export type StoreHost = {
  session: NativeSession;
  editTab: (id: string, change: (tab: NativeTab) => void) => void;
  existingController: (id: string) => { address: string } | undefined;
};
export type ClosedItem = {
  tab: NativeTab;
  workspaceID: string;
  tabIndex: number;
  paneID: string | null;
  replacementID: string | null;
  paneStates: [string, Navigation][];
};
type NavController = {
  title: string;
  address: string;
  backItemClosesPage: boolean;
  webView: { canGoBack: boolean; goBack: () => void };
};
export type NavigationRead = {
  session: NativeSession;
  closeLinkTabOnBack: boolean;
  closeLinkPaneOnBack: boolean;
  existingController: (id: string) => NavController | undefined;
};
export type PendingEntry = {
  tabID: string;
  paneID: string;
  kind: { type: "tab" | "pane"; previous: string };
  previousZoom: string | null;
};
export type LifecycleHost = Omit<StoreHost, "existingController"> &
  NavigationRead & {
    readonly sidebarTabs:NativeTab[];
    isPrivate:boolean;
    copySession:()=>NativeSession;
    paneMoveRevision:number;
    host: SessionHost;
    closedItems: ClosedItem[];
    session: NativeSession;
    linkOpeners: Record<string, string>;
    selectedTab: NativeTab;
    pendingAddressEntry: PendingEntry | null;
    zoomedPanes: Record<string, string | null>;
    zoomedPane: string | null;
    sleepingPanes: Record<string, Navigation>;
    browsers: Record<string, { address: string; title:string }>;
    snapshot: (tab: NativeTab) => NativeTab;
    closedPaneStates: (ids: string[]) => [string, Navigation][];
    removeController: (id: string) => void;
    focus: (id: string) => void;
    select: (id: string) => void;
    requestAddress: () => void;
    saveSoon: () => void;
    blocked: (target: readonly [string, null]) => void;
    // Native popup views have no browser equivalent; web callers leave this unset.
    controller: (p: PageHandle, popupView?: string) => { navigate: (url: string) => void };
    canonicalAddress: (url: string) => string;
    nativePageTitle: (url: string) => string | undefined;
  };

export type SessionHost = {
  remapping: (layout: Tree, ids: Map<string, string>) => Tree | null;
  uuid: () => string;
  tab: (title?: string, pages?: PageHandle[]) => NativeTab;
  axis: (edge: Edge) => Axis;
  isBefore: (edge: Edge) => boolean;
  paneIDs: (tree: Tree) => string[];
  inserting: (layout: Tree, source: string | Tree, target: string, edge: Edge) => Tree | null;
  restoring: (tree: Tree, id: string, previous: Tree) => Tree | null;
  removing: typeof removing;
  moving:(layout:Tree,source:string,target:string,edge:Edge)=>Tree|null;
  page: (address: string) => PageHandle;
  splitting: (layout: Tree, target: string, pageID: string, axis: Axis) => Tree;
};
