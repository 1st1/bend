// Host ABI for the native store. All imports here are erased in the browser build.
import type { Leaf, Tree, Tab, Axis } from "./workspace";
import type { Edge, removing } from "./generated/pane-ops";

export type PageHandle = {
  favoriteID?: string | null;
  originPageID?: string;
  id: string;
  isPinned: boolean;
  leaf: Leaf;
  address: string;
  pinnedAddress: string | null;
};

export type NativeTab = {
  originTabID?: string;
  title: string;
  web?: Tab;
  id: string;
  pages: PageHandle[];
  layout: Tree;
  focusedPane: string;
  commandClickPaneID: string | null;
};
export type NativeSession = { workspaces: { id: string; tabs: NativeTab[] }[]; selectedTab: string };
export type Favorite = {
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
  paneStates: [string, Leaf][];
};
type NavController = {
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
    host: SessionHost;
    closedItems: ClosedItem[];
    session: NativeSession;
    linkOpeners: Record<string, string>;
    selectedTab: NativeTab;
    pendingAddressEntry: PendingEntry | null;
    zoomedPanes: Record<string, string | null>;
    zoomedPane: string | null;
    sleepingPanes: Record<string, Leaf>;
    browsers: Record<string, { address: string }>;
    snapshot: (tab: NativeTab) => NativeTab;
    closedPaneStates: (ids: string[]) => [string, Leaf][];
    removeController: (id: string) => void;
    focus: (id: string) => void;
    select: (id: string) => void;
    requestAddress: () => void;
    saveSoon: () => void;
    blocked: (target: readonly [string, null]) => void;
    controller: (page: PageHandle) => PageHandle;
    canonicalAddress: (url: string) => string;
    nativePageTitle: (url: string) => string | undefined;
  };

export type SessionHost = {
  uuid: () => string;
  tab: (title?: string, pages?: PageHandle[]) => NativeTab;
  axis: (edge: Edge) => Axis;
  isBefore: (edge: Edge) => boolean;
  paneIDs: (tree: Tree) => string[];
  inserting: (layout: Tree, source: string | Tree, target: string, edge: Edge) => Tree | null;
  restoring: (tree: Tree, id: string, previous: Tree) => Tree | null;
  removing: typeof removing;
  page: (address: string) => PageHandle;
  splitting: (layout: Tree, target: string, pageID: string, axis: Axis) => Tree;
};
