import {emptyHistory} from "./history";
import {validWindowSession} from "./sessionHost";
import {isBuiltIn,replacesWebView,seedsController} from "./generated/navigation-policy";
import {
  favoriteRecord,
  makeTab,
  leaf,
  freshNavigation,
  type Workspace,
  type Tree,
  type Navigation,
} from "./workspace";

export function serializeWorkspace(state:Workspace,sharedHistory=false){
  return JSON.stringify({...state,navigationVersion:2,history:sharedHistory?undefined:state.history,cycle:undefined,closedItems:undefined,addressRequest:undefined,pendingEntry:undefined});
}

// Older snapshots stored built-in addresses as ordinary Back/Forward items.
// Only the portion owned by the current WebView can survive its replacement.
function migrateNavigation(s:Workspace):Workspace {
  const builtin=(url:string)=>isBuiltIn(URL.parse(url)?.protocol.slice(0,-1)??null);
  for(const workspace of s.workspaces)for(const tab of workspace.tabs)for(const p of tab.pages){
    const nav=s.navigation[p.id];if(!nav)continue;
    const seeded=nav.seeded??seedsController(!!tab.originTabID,!!p.originPageID);
    const fresh=freshNavigation(p.id,p.address,seeded);
    if(builtin(p.address)||nav.history[nav.cursor]!==p.address){
      s.navigation[p.id]=fresh;continue;
    }
    let lo=nav.cursor,hi=lo;
    const boundary=(before:string,after:string)=>replacesWebView(false,builtin(before),builtin(after),false);
    while(lo>0&&!boundary(nav.history[lo-1],nav.history[lo]))lo--;
    while(hi+1<nav.history.length&&!boundary(nav.history[hi],nav.history[hi+1]))hi++;
    const prefix=fresh.closeMarker?[fresh.closeMarker]:[];
    s.navigation[p.id]={...fresh,history:[...prefix,...nav.history.slice(lo,hi+1)],cursor:prefix.length+nav.cursor-lo};
  }
  return s;
}

// Desktop v1 embedded navigation and pin state in layout leaves. Upgrade the
// saved window once on read; all subsequent writes use the shared session.
export function restoreWorkspace(raw: string): Workspace {
  const saved = JSON.parse(raw);
  if (saved.workspaces) {
    if (!saved.navigation || !validWindowSession(saved)) throw Error('Invalid saved window session');
    const restored={...saved,history:saved.history??emptyHistory()};
    return saved.navigationVersion===2?restored:migrateNavigation(restored);
  }
  const { tabs: old, active: selectedTab, favoritePanes, favorites, ...rest } = saved;
  type LegacyTree =
    | ({ id: string } & Navigation & { pinned?: boolean; pinnedURL?: string; originPageID?: string })
    | {
        id: string;
        axis: "horizontal" | "vertical";
        ratio: number;
        isAutomatic?: boolean;
        a: LegacyTree;
        b: LegacyTree;
      };
  const navigation: Workspace["navigation"] = {};
  const tabs = old.map(({ tree, focus, id, ...meta }: { tree: LegacyTree; focus: string; id: string }) => {
    const pages: ReturnType<typeof leaf>[] = [];
    function convert(t: LegacyTree): Tree {
      if ("axis" in t) return { ...t, a: convert(t.a), b: convert(t.b) };
      const { history, cursor } = t;
      navigation[t.id] = { history, cursor };
      pages.push({
        ...leaf(t.id, history[cursor]),
        isPinned: !!t.pinned,
        pinnedAddress: t.pinnedURL ?? null,
        originPageID: t.originPageID,
        favoriteID: favorites.find((url: string) => favoritePanes[url] === t.id),
      });
      return { id: t.id };
    }
    const layout = convert(tree);
    return { ...makeTab(id, pages[0]), ...meta, pages, layout, focusedPane: focus };
  });
  const result = {
    ...rest,
    workspaces: [{ id: "workspace", tabs }],
    selectedTab,
    navigation,
    favorites: favorites.map((u: string) => favoriteRecord(u)),
  };
  if (!validWindowSession(result)) throw Error("Invalid saved selection");
  return migrateNavigation(result);
}
