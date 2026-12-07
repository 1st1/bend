import {windowEvent} from "../macos/windowServer";
import { tabDropSlot } from "./generated/interaction-policy";
import { tabThreshold, rowInset, tabHover, tabReturn } from "./generated/sidebar-policy";
import { revealRow } from "../macos/scrollList";
import { followPointer } from "../macos/drag";
import type { RefObject } from "react";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import {
  partitionWindow,paneTitle,
  tabPinned,
  reorder,
  tabTitle,
  type Action,
  type Tree, type Tab,pageIn,
  type Workspace,
} from "./workspace";

import type { Edge } from "./generated/pane-ops";
import { hitEdge, paintPlacement } from "./dropPlacement";
export function floatDragPreview(el: HTMLElement) {
  if (el.showPopover) {
    el.popover = "manual";
    el.showPopover();
  }
}
function thumbnail(tree: Tree,tab:Tab): HTMLElement {
  const node = document.createElement("div");
  if ("axis" in tree) {
    node.className = "mini-split " + tree.axis;
    const first = thumbnail(tree.a,tab),
      second = thumbnail(tree.b,tab);
    first.style.flexGrow = String(tree.ratio);
    second.style.flexGrow = String(1 - tree.ratio);
    node.append(first, second);
  } else {
    node.className = "mini-page";
    node.textContent = paneTitle(pageIn(tab,tree.id).address);
  }
  return node;
}

export type TabGesture = {
  move(x: number, y: number, replayPane?: HTMLElement): void;
  end(cancel?: boolean): void;
};
export type TabDragSurface = {
  rows(): HTMLElement[];
  reveal(row: HTMLElement): void;
  begin(row: HTMLElement, x: number, y: number): TabGesture;
  paneTarget():
    | { element: HTMLElement; left: number; right: number; bottom: number }
    | undefined;
};

// Pointer capture, not HTML drag-and-drop: the system drag ghost cannot
// change from a grabbed row into a join badge or a detached thumbnail.
export function useTabTracking(
  list: RefObject<HTMLDivElement | null>,
  s: Workspace,
  send: (a: Action) => void,
  previewTab: (id: string) => void,
  cancelTooltip: () => void,
  replay: RefObject<TabDragSurface | null>,
) {
  const live = useRef({ s, send, previewTab, cancelTooltip });
  live.current = { s, send, previewTab, cancelTooltip };
  useEffect(() => {
    const rows = list.current,
      shell = rows?.closest<HTMLElement>(".browser");
    if (!rows || !shell) return;
    const sidebar = rows.closest("aside")!;
    let stop: (() => void) | undefined;
    function begin(
      row: HTMLElement,
      startX: number,
      startY: number,
    ): TabGesture {
      stop?.();
      const id = row.dataset.tabId!, original = live.current.s.selectedTab,
        box = row.getBoundingClientRect(),
        gx = startX - box.left,
        gy = startY - box.top;
      const frame=window.frameElement?.matches('iframe[data-bend-window]')?window.frameElement as HTMLIFrameElement:null;
      let overlay:HTMLElement|undefined,drop:{x:number;y:number}|null=null;
      let floating: HTMLElement | undefined,
        outside: HTMLElement | undefined,
        badge: HTMLElement | undefined;
      let paneMarker: HTMLElement | undefined, joinRow: HTMLElement | undefined;
      let action: Action | null = null,
        hover = "",
        timer = 0,
        previewed = "",
        returned = false;
      function arm(key: string, delay = 0) {
        if (key === hover) return;
        clearTimeout(timer);
        hover = key;
        if (key)
          timer = window.setTimeout(() => {
            const target = key === "return" ? id : key;
            flushSync(() => live.current.previewTab(target));
            previewed = key === "return" ? "" : target;
            if (previewed) mark(shell!.querySelector(".canvas .pane-layout"), "right");
          }, delay);
      }
      function mark(host: HTMLElement | null, edge: Edge) {
        if (!host) { paneMarker?.remove(); return; }
        paneMarker ??= document.createElement("div");
        paintPlacement(paneMarker,host,edge);
      }
      const slots = () =>
        Array.from(rows!.querySelectorAll<HTMLElement>("[data-tab-slot]"));
      function resetSlots() {
        for (const slot of slots())
          (slot.firstElementChild as HTMLElement).style.removeProperty(
            "--slots",
          );
      }
      function finish() {
        clearTimeout(timer);
        stop = undefined;
        if (!floating) return;
        floating.remove();
        outside?.remove();
        overlay?.remove();
        badge?.remove();
        paneMarker?.remove();
        joinRow?.removeAttribute("data-placement");
        delete row!.dataset.lifted;
        resetSlots();
        delete shell!.dataset.dragKind;
        delete shell!.dataset.dragId;
      }
      function move(x: number, y: number, replayPane?: HTMLElement) {
        if (!row!.isConnected) {
          finish();
          return;
        }
        if (!floating) {
          const source = live.current.s.workspaces[0].tabs.find((t) => t.id === id);
          if (!source) {
            finish();
            return;
          }
          live.current.cancelTooltip();
          // A sidebar reorder lifts the source into selection. A drag straight
          // into another tab's visible pane must retain that destination.
          if (!document.elementFromPoint(x, y)?.closest(".canvas"))
            flushSync(() => live.current.send({ type: "select", id }));
          floating = row!.cloneNode(true) as HTMLElement;
          floating.removeAttribute("data-tab-id");
          floating.className = "tabrow selected lifted-row";
          floating.classList.toggle("pinned", tabPinned(source));
          floating.style.width = `${box.width}px`;
          floating.inert = true;
          floating.ariaHidden = "true";
          badge = document.createElement("div");
          badge.className = "tab-join-badge";
          badge.textContent = "Join tabs";
          badge.ariaHidden = "true";
          outside = document.createElement("div");
          outside.className = "detached-tab-card";
          outside.ariaHidden = "true";
          outside.append(
            document.createTextNode(tabTitle(source)),
            thumbnail(source.layout,source),
          );
          if(frame){
            // A popover can escape a CSS clip, but not its document's viewport.
            // Paint both previews in the desktop, retaining capture in the source.
            overlay=frame.ownerDocument.createElement('div');overlay.className='desktop-tab-ghost bend-surface';
            overlay.inert=true;overlay.ariaHidden='true';frame.ownerDocument.body.append(overlay);
            overlay.append(floating,outside);
          }else{document.body.append(outside);shell!.append(floating);floatDragPreview(floating)}
          shell!.append(badge);
          row!.dataset.lifted = "true";
          shell!.dataset.dragKind = "tab";
          shell!.dataset.dragId = id;
        }
        const win = shell!.getBoundingClientRect(),
          inside =
            x >= win.left && x < win.right && y >= win.top && y < win.bottom;
        const position = (el: HTMLElement, left: number, top: number) =>
          (el.style.transform = `translate(${left}px,${top}px)`);
        const origin=frame?.getBoundingClientRect(),px=x+(origin?.left??0),py=y+(origin?.top??0);
        drop=frame && !inside?{x:px,y:py}:null;
        position(
          floating,
          px - gx - (frame || floating.popover ? 0 : win.left),
          py - gy - (frame || floating.popover ? 0 : win.top),
        );
        position(
          badge!,
          x - win.left + 12,
          y - win.top + Math.max(32, box.height - gy + 12),
        );
        const nearWindow =
          x >= win.left - 12 &&
          x <= win.right + 12 &&
          y >= win.top - 12 &&
          y <= win.bottom + 12;
        outside!.dataset.expanded = String(!nearWindow);
        outside!.style.left = `${px}px`;
        outside!.style.top = `${py}px`;
        outside!.style.transform = "translate(-46%,-50%)";
        floating.hidden = !inside;
        outside!.hidden = inside;
        badge!.hidden = true;
        joinRow?.removeAttribute("data-placement");
        joinRow = undefined;
        action = null;
        returned = false;
        const side = sidebar.getBoundingClientRect();
        if (inside && x >= side.left && x < side.right) {
          const all = slots(),
            viewport = rows!.getBoundingClientRect();
          if (y >= viewport.top && y <= viewport.bottom) {
            if (y - viewport.top < 14) rows!.scrollTop -= 8;
            else if (viewport.bottom - y < 14) rows!.scrollTop += 8;
          }
          const visible = all.filter((slot) => {
            const r = slot.getBoundingClientRect();
            return (
              r.bottom > viewport.top &&
              r.top < viewport.bottom &&
              slot.dataset.tabSlot !== id
            );
          });
          const stride =
            box.height + parseFloat(getComputedStyle(rows!).rowGap);
          const center = visible.find((slot) => {
            const r = slot.getBoundingClientRect(),
              dy =
                Number(
                  (
                    slot.firstElementChild as HTMLElement
                  ).style.getPropertyValue("--slots"),
                ) * stride;
            return (
              x >= r.left &&
              x <= r.right &&
              y >= Math.max(viewport.top, r.top + dy + rowInset(r.height)) &&
              y <= Math.min(viewport.bottom, r.bottom + dy - rowInset(r.height))
            );
          });
          if (center) {
            const target = center.dataset.tabSlot!;
            joinRow = center.firstElementChild as HTMLElement;
            joinRow.dataset.placement = "join";
            badge!.hidden = false;
            action = { type: "joinTabs", from: id, to: target };
            mark(previewed === target ? shell!.querySelector(".canvas .pane-layout") : null, "right");
            arm(target, tabHover);
            return;
          }
          paneMarker?.remove();
          const placement = tabDropSlot(visible,y,(slot) => {
            const r = slot.getBoundingClientRect();
            return r.top + r.height / 2;
          });
          const to = placement?.target.dataset.tabSlot;
          if (to && placement) {
            const ids = all.map((slot) => slot.dataset.tabSlot!),
              order = reorder(ids, id, to, placement.after);
            all.forEach((slot, i) =>
              (slot.firstElementChild as HTMLElement).style.setProperty(
                "--slots",
                String(
                  slot.dataset.tabSlot === id ? 0 : order.indexOf(ids[i]) - i,
                ),
              ),
            );
            action = {
              type: "reorder",
              kind: "tab",
              from: id,
              to,
              after: placement.after,
            };
          }
          returned = !!previewed;
          arm(returned ? "return" : "", tabReturn);
          return;
        }
        resetSlots();
        arm("");
        const hit = () => document.elementFromPoint(x, y)?.closest<HTMLElement>(".canvas .tree-leaf:not([data-clipped])");
        if (inside && !previewed && original !== id && live.current.s.selectedTab === id && hit())
          flushSync(() => live.current.previewTab(original));
        const pane =
          inside &&
          (replayPane ?? hit());
        if (pane && shell!.contains(pane) && live.current.s.selectedTab !== id) {
          const edge = hitEdge(pane,x,y);
          if (!edge) { paneMarker?.remove(); return; }
          action = {
            type: "joinTabs",
            from: id,
            to: live.current.s.selectedTab,
            pane: pane.dataset.pane,
            edge,
          };
          mark(pane.querySelector(".pane"), edge);
          badge!.hidden = false;
        } else paneMarker?.remove();
      }
      const end = (canceled = false) => {
        finish();
        if(!canceled && frame && drop){
          const parts=partitionWindow(live.current.s,id);
          const tearOff={...drop,workspace:parts?.detached,accepted:false};
          frame.dispatchEvent(new CustomEvent(windowEvent,{detail:{tearOff}}));
          if(tearOff.accepted && parts)live.current.send({type:'didTearOff',id});
          return;
        }
        if(canceled && frame && floating && original!==live.current.s.selectedTab)live.current.previewTab(original);
        if (!canceled) {
          if (returned) live.current.send({ type: "select", id });
          if (action) live.current.send(action);
        }
      };
      stop = () => end(true);
      return { move, end };
    }
    replay.current = {
      rows: () =>
        Array.from(rows.querySelectorAll<HTMLElement>("[data-tab-id]")),
      reveal: (row) => revealRow(rows, row),
      begin,
      paneTarget() {
        const element = shell.querySelector<HTMLElement>(
          ".canvas .tree-leaf:not([data-clipped])",
        );
        if (!element) return;
        const frame = shell.getBoundingClientRect(),
          pane = element.getBoundingClientRect();
        return {
          element,
          left: Math.max(sidebar.getBoundingClientRect().right, pane.left),
          right: Math.min(frame.right, pane.right),
          bottom: Math.min(frame.bottom, pane.bottom),
        };
      },
    };
    function press(event: PointerEvent) {
      if (
        event.button !== 0 ||
        !event.isPrimary ||
        event.pointerType === "touch"
      )
        return;
      const row = (event.target as Element)
        .closest<HTMLElement>(".tab-select")
        ?.closest<HTMLElement>("[data-tab-id]");
      if (!row) return;
      const gesture = begin(row, event.clientX, event.clientY);
      // A fast first move can already be outside the guest document. Capture
      // on the pressed button (so an ordinary click still selects that tab).
      if(window.frameElement?.matches('iframe[data-bend-window]'))
        row.querySelector('.tab-select')!.setPointerCapture(event.pointerId);
      stop = followPointer(rows!, event, {
        threshold: tabThreshold,
        onMove: (e) => gesture.move(e.clientX, e.clientY),
        onEnd: (_, canceled) => gesture.end(canceled),
      });
    }
    rows.addEventListener("pointerdown", press);
    return () => {
      stop?.();
      replay.current = null;
      rows.removeEventListener("pointerdown", press);
    };
  }, [list, replay]);
}
