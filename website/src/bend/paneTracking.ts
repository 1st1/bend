import {dragAnchor} from './generated/preview-geometry';
import {panePlacement,paneHoverDelay,acceptsPaneHover,acceptsPaneCanvas,type SidebarDragHit} from "./generated/sidebar-drag";
import { paneThreshold } from "./generated/sidebar-policy";
import { followPointer } from "../macos/drag";
import {expandDragCard,sizeDragCard,desktopFrame,desktopPoint,dragLayer,floatDragPreview} from "./dragPreview";
import { hitEdge, paintPlacement } from "./dropPlacement";
import {activeTab,windowTabs,type Action,type Workspace} from "./workspace";

export function trackPane(
  e: React.PointerEvent<HTMLButtonElement>,
  id: string,
  title: string,
  send: (a: Action) => void,
  miniature: () => HTMLElement,
  session:()=>Workspace,
  dropPane:(frame:HTMLIFrameElement,point:{x:number;y:number},owner:string,id:string)=>void,
) {
  if (e.button !== 0 || !e.isPrimary) return;
  const shell = e.currentTarget.closest<HTMLElement>(".browser")!,
    owner = shell.dataset.tab!;
  const guest=desktopFrame(), viewport=e.currentTarget.closest<HTMLElement>(".pane")!.getBoundingClientRect();
  if(guest)e.currentTarget.setPointerCapture(e.pointerId);
  let overlay:HTMLElement|undefined,drop:{x:number;y:number}|null=null;
  function mount(el:HTMLElement){if(guest){overlay??=dragLayer(guest);overlay.append(el)}else{shell.append(el);floatDragPreview(el)}}
  let card: HTMLElement | undefined,
    row: HTMLElement | undefined,
    marker: HTMLElement | undefined,
    hover = "",
    timer = 0,
    action: Action | null = null,
    insertion:SidebarDragHit|null=null;
  let borrowed: HTMLElement | null = null,
    joined: HTMLElement | null = null;
  let shifted: HTMLElement[] = [];
  function borrow(next: HTMLElement | null) {
    if (next === borrowed) return;
    borrowed?.removeAttribute("data-borrowed");
    borrowed = next;
    if (next) {
      next.dataset.borrowed = "";
      shell.dataset.livePane = id;
    } else delete shell.dataset.livePane;
  }
  function placement(join: HTMLElement | null, next: HTMLElement[]) {
    if (join !== joined) {
      joined?.removeAttribute("data-placement");
      joined = join;
      if (join) join.dataset.placement = "join";
    }
    for (const el of shifted)
      if (!next.includes(el)) el.style.removeProperty("--slots");
    for (const el of next)
      if (!shifted.includes(el)) el.style.setProperty("--slots", "1");
    shifted = next;
  }
  function finish() {
    clearTimeout(timer);
    borrow(null);
    placement(null, []);
    marker?.remove();
    card?.remove();
    row?.remove();overlay?.remove();
    delete shell.dataset.dragKind;
    delete shell.dataset.dragId;
  }
  function update(ev: PointerEvent) {
    const x = ev.clientX,
      y = ev.clientY;
    if (!card) {
      card = miniature();
      mount(card);
      shell.dataset.dragKind = "pane";
      shell.dataset.dragId = id;
    }
    action = null;
    const frame = shell.getBoundingClientRect(),
      hit = document.elementFromPoint(x, y),
      sidebar = hit?.closest<HTMLElement>(".sidebar");
    const pos=guest?desktopPoint(guest,x,y):{x:x-(card.popover?0:frame.left),y:y-(card.popover?0:frame.top)};
    drop=guest&&(x<frame.left||x>=frame.right||y<frame.top||y>=frame.bottom)?pos:null;
    let nextHover = "";
    let nextJoin: HTMLElement | null = null,
      nextShift: HTMLElement[] = [];
    if (card.hidden !== !!sidebar) card.hidden = !!sidebar;
    if (!sidebar)sizeDragCard(card,viewport,expandDragCard(guest,pos.x,pos.y,card.dataset.expanded==='true'));
    if (!sidebar)
      card.style.transform = `translate3d(${pos.x}px,${pos.y}px,0) ${dragAnchor}`;
    if (row && row.hidden !== !sidebar) row.hidden = !sidebar;
    if (sidebar && shell.contains(sidebar)) {
      if (marker?.isConnected) marker.remove();
      const slots = Array.from(
          sidebar.querySelectorAll<HTMLElement>("[data-tab-slot]"),
        ),
        tablist = sidebar.querySelector(".tablist")!,
        spacing = parseFloat(getComputedStyle(tablist).rowGap),
        list = tablist.getBoundingClientRect();
      const measured=slots.map(slot=>({id:slot.dataset.tabSlot!,frame:slot.getBoundingClientRect(),clip:list,offset:0}));
      const hit=panePlacement(measured,{x,y},spacing,(measured[0]?.frame.height??0)+spacing,insertion);
      insertion=hit && hit.kind!=='join'?hit:null;
      const dest=hit?.kind==='join'?slots.find(slot=>slot.dataset.tabSlot===hit.id):null;
      if (!row) {
        row = (slots[0]?.firstElementChild?.cloneNode(true) ??
          document.createElement("div")) as HTMLElement;
        row.removeAttribute("data-tab-id");
        row.className = "tabrow selected lifted-row";
        row.inert = true;
        row.ariaHidden = "true";
        const text = row.querySelector(".tab-title");
        if (text) text.textContent = title;
        else row.textContent = title;
        row.querySelector("small")?.remove();
        mount(row);
      }
      row.style.width = `${list.width}px`;
      row.style.transform = `translate3d(${pos.x}px,${pos.y}px,0) translate(-50%,-50%)`;
      if (insertion) {
        const index =
          slots.findIndex((s) => s.dataset.tabSlot === insertion!.id) +
          Number(insertion.kind==='after');
        nextShift = slots
          .slice(index)
          .map((s) => s.firstElementChild as HTMLElement);
        action = {
          type: "detach",
          id,
          anchor: insertion.id,
          after: insertion.kind==='after',
        };
      } else if (dest) {
        nextHover = dest.dataset.tabSlot!;
        if (nextHover !== owner) {
          nextJoin = dest.firstElementChild as HTMLElement;
          action = {
            type: "movePaneToTab", from:id, tab:nextHover,
          };
        }
      } else action = { type: "detach", id };
      borrow(
        shell.dataset.tab === owner && nextHover !== owner
          ? shell.querySelector(
              `.canvas .tree-leaf[data-pane="${CSS.escape(id)}"]`,
            )
          : null,
      );
    } else {
      insertion = null;
      // Restore the real pane frames before hit-testing the canvas on re-entry.
      const wasBorrowed = !!borrowed;
      borrow(null);
      const pane = (
        wasBorrowed ? document.elementFromPoint(x, y) : hit
      )?.closest<HTMLElement>(".canvas .tree-leaf");
      const edge = pane && hitEdge(pane,x,y);
      const state=session(),target=pane?.dataset.pane;
      if (pane && edge && target && acceptsPaneCanvas(id,target,shell.dataset.tab===state.selectedTab,
          !!state.zooms?.[state.selectedTab],windowTabs(state).some(t=>t.id===owner&&t.pages.some(p=>p.id===id)),
          activeTab(state).pages.some(p=>p.id===target))) {
        action = { type: "movePane", from: id, to: pane.dataset.pane!, edge };
        marker ??= document.createElement("div");
        const host = pane.querySelector<HTMLElement>(".pane");
        if (host) paintPlacement(marker,host,edge);
      } else if (marker?.isConnected) marker.remove();
    }
    placement(nextJoin, nextShift);
    if (nextHover !== hover) {
      clearTimeout(timer);
      hover = nextHover;
      if(hover){
        const target=hover,delay=paneHoverDelay(target,owner,shell.dataset.tab!,true);
        const select=()=>{
          if(!acceptsPaneHover(shell.dataset.dragKind==='pane'&&shell.dataset.dragId===id,hover===target,
              !!shell.querySelector(`[data-tab-slot="${CSS.escape(target)}"]`)))return;
          borrow(null);send({type:'previewPaneDrag',target});
        };
        if(delay===0)select();else if(delay!==null)timer=window.setTimeout(select,delay);
      }
    }
  }
  followPointer(shell, e.nativeEvent, {
    threshold: paneThreshold,
    everyMove:true,
    onMove: update,
    onEnd: (_, canceled) => {
      finish();
      // Like PaneDragSourceView.cancelDrag(), dismiss tracking only. An
      // already-delivered previewPaneDrag is a committed selection.
      if(canceled)return;
      if(guest && drop){dropPane(guest,drop,owner,id);return}
      if(action)send(action);
    },
  });
}
