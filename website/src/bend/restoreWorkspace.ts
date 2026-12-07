import {emptyHistory} from "./history";
import {validWindowSession} from "./sessionHost";
import {
  favoriteRecord,
  makeTab,
  leaf,
  type Workspace,
  type Tree,
  type Navigation,
} from "./workspace";

export function serializeWorkspace(state:Workspace,sharedHistory=false){
  return JSON.stringify({...state,history:sharedHistory?undefined:state.history,cycle:undefined,closedItems:undefined,addressRequest:undefined,pendingEntry:undefined});
}

// Desktop v1 embedded navigation and pin state in layout leaves. Upgrade the
// saved window once on read; all subsequent writes use the shared session.
export function restoreWorkspace(raw: string): Workspace {
  const saved = JSON.parse(raw);
  if (saved.workspaces) {
    if (!saved.navigation || !validWindowSession(saved)) throw Error('Invalid saved window session');
    return {...saved,history:saved.history??emptyHistory()};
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
  return result;
}
