import {dragAnchor} from './generated/preview-geometry';
import { paneThreshold, rowInset, insertionTolerance, paneHover } from "./generated/sidebar-policy";
import { followPointer } from "../macos/drag";
import {expandDragCard,sizeDragCard,desktopFrame,desktopPoint,dragLayer,floatDragPreview} from "./dragPreview";
import { hitEdge, paintPlacement } from "./dropPlacement";
import type { Action } from "./workspace";

export function trackPane(
  e: React.PointerEvent<HTMLButtonElement>,
  id: string,
  title: string,
  send: (a: Action) => void,
  miniature: () => HTMLElement,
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
    insertion:
      | { id: string; after: boolean; top: number; bottom: number }
      | undefined;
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
      // Hit-test stationary slots, not their sliding children or the lifted
      // preview. An insertion gap must yield as soon as we enter a row center.
      const inList =
        x >= list.left && x < list.right && y >= list.top && y < list.bottom;
      const dest =
        inList &&
        slots.find((slot) => {
          const r = slot.getBoundingClientRect();
          return (
            x >= r.left &&
            x < r.right &&
            y >= r.top + rowInset(r.height) &&
            y < r.bottom - rowInset(r.height)
          );
        });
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
      if (dest || !inList) insertion = undefined;
      else if (
        x < list.left ||
        x > list.right ||
        !insertion ||
        y < insertion.top ||
        y > insertion.bottom
      ) {
        insertion = undefined;
        slots.some((slot, i) => {
          const r = slot.getBoundingClientRect(),
            after = i === slots.length - 1 && y >= r.top + r.height / 2;
          if (
            x < r.left ||
            x > r.right ||
            Math.abs(y - (after ? r.bottom : r.top)) > insertionTolerance(r.height,spacing)
          )
            return false;
          const top = r.top + (after ? r.height + spacing : 0);
          insertion = {
            id: slot.dataset.tabSlot!,
            after,
            top: top - spacing,
            bottom: top + r.height,
          };
          return true;
        });
      }
      if (insertion) {
        const index =
          slots.findIndex((s) => s.dataset.tabSlot === insertion!.id) +
          Number(insertion.after);
        nextShift = slots
          .slice(index)
          .map((s) => s.firstElementChild as HTMLElement);
        action = {
          type: "detach",
          id,
          anchor: insertion.id,
          after: insertion.after,
        };
      } else if (dest) {
        nextHover = dest.dataset.tabSlot!;
        if (nextHover !== owner) {
          nextJoin = dest.firstElementChild as HTMLElement;
          action = {
            type: "movePane",
            from: id,
            to: dest.dataset.focus!,
            edge: "right",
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
      insertion = undefined;
      // Restore the real pane frames before hit-testing the canvas on re-entry.
      const wasBorrowed = !!borrowed;
      borrow(null);
      const pane = (
        wasBorrowed ? document.elementFromPoint(x, y) : hit
      )?.closest<HTMLElement>(".canvas .tree-leaf");
      const edge = pane && hitEdge(pane,x,y);
      if (
        pane && edge &&
        pane.dataset.pane !== id &&
        !shell.querySelector(".pane[data-zoomed]")
      ) {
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
      if (hover && hover !== shell.dataset.tab) {
        if (hover === owner) send({ type: "select", id: owner });
        else
          timer = window.setTimeout(() => {
            borrow(null);
            send({ type: "select", id: hover });
          }, paneHover);
      }
    }
  }
  followPointer(shell, e.nativeEvent, {
    threshold: paneThreshold,
    onMove: update,
    onEnd: (_, canceled) => {
      finish();
      if(canceled && guest && shell.dataset.tab!==owner)send({type:'select',id:owner});
      if(!canceled && guest && drop){dropPane(guest,drop,owner,id);return}
      if (!canceled && action) send(action);
    },
  });
}
