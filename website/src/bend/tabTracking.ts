import {dragAnchor} from "./generated/preview-geometry";
import {sizeDragCard,expandDragCard,previewViewport,desktopFrame,desktopPoint,dragLayer,floatDragPreview,tearOff} from "./dragPreview";
import {canJoinCanvas,slotOffset,tabPlacement,hoverTarget,hoverDelay,acceptsHover} from "./generated/sidebar-drag";
import { tabThreshold } from "./generated/sidebar-policy";
import { revealRow } from "../macos/scrollList";
import { followPointer } from "../macos/drag";
import type { RefObject } from "react";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import {
  tabPinned,
  tabTitle,
  type Action,
  type Tab,
  type Workspace,
} from "./workspace";

import type { Edge } from "./generated/pane-ops";
import { hitEdge, paintPlacement } from "./dropPlacement";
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
  previewTab: (id: string,clearZoom?:boolean) => void,
  cancelTooltip: () => void,
  replay: RefObject<TabDragSurface | null>,
  preview: (v:{tab:Tab;host:HTMLElement}|null)=>void,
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
      const frame=desktopFrame();
      let overlay:HTMLElement|undefined,drop:{x:number;y:number}|null=null;
      let floating: HTMLElement | undefined,
        outside: HTMLElement | undefined,
        badge: HTMLElement | undefined;
      const viewport=previewViewport(shell!);
      let thumb:{tab:Tab;host:HTMLElement}|undefined,shown=false;
      let paneMarker: HTMLElement | undefined, joinRow: HTMLElement | undefined;
      let action: Action | null = null,
        hover:string|null = null,
        timer = 0,
        previewed:string|null = null;
      function arm(target:string|null){
        if(target===hover)return;
        clearTimeout(timer);hover=target;
        if(target===null)return;
        timer=window.setTimeout(()=>{
          const state=live.current.s,exists=(key:string)=>state.workspaces.some(w=>w.tabs.some(t=>t.id===key));
          const join=action?.type==='joinTabs'&&!action.pane?action.to:null;
          if(!acceptsHover(target,hover,id,row.isConnected&&shell!.dataset.dragId===id,exists(id),true,state.selectedTab,previewed,join,exists(target)))return;
          flushSync(()=>live.current.previewTab(target,target!==id));
          previewed=target===id?null:target;
          if(previewed)mark(shell!.querySelector('.canvas .pane-layout'),'right');
        },hoverDelay(target===id));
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
        clearTimeout(timer);hover=null;
        stop = undefined;
        if (!floating) return;
        floating.remove();
        if(shown)preview(null);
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
          thumb={tab:source,host:document.createElement('div')};
          thumb.host.className='detached-viewport';outside.append(document.createTextNode(tabTitle(source)),thumb.host);
          if(frame){
            overlay=dragLayer(frame);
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
        const {x:px,y:py}=frame?desktopPoint(frame,x,y):{x,y};
        if(!inside && !shown && thumb){shown=true;preview(thumb)}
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
        sizeDragCard(outside!,viewport,expandDragCard(frame,px,py,outside!.dataset.expanded==='true'));
        outside!.style.left = `${px}px`;
        outside!.style.top = `${py}px`;
        outside!.style.transform = dragAnchor;
        floating.hidden = !inside;
        outside!.hidden = inside;
        badge!.hidden = true;
        joinRow?.removeAttribute("data-placement");
        joinRow = undefined;
        action = null;
        const side = sidebar.getBoundingClientRect();
        if (inside && x >= side.left && x < side.right) {
          const all = slots(),
            viewport = rows!.getBoundingClientRect();
          if (y >= viewport.top && y <= viewport.bottom) {
            if (y - viewport.top < 14) rows!.scrollTop -= 8;
            else if (viewport.bottom - y < 14) rows!.scrollTop += 8;
          }
          const stride=box.height+parseFloat(getComputedStyle(rows!).rowGap);
          const hit=tabPlacement(all.map(slot=>({id:slot.dataset.tabSlot!,frame:slot.getBoundingClientRect(),clip:viewport,
            offset:Number((slot.firstElementChild as HTMLElement).style.getPropertyValue('--slots'))*stride})),{x,y},id);
          arm(hoverTarget(hit?.kind==='join'?hit.id:null,id,true,live.current.s.selectedTab,previewed));
          if(hit?.kind==='join'){
            const target=hit.id;
            joinRow=all.find(slot=>slot.dataset.tabSlot===target)!.firstElementChild as HTMLElement;
            joinRow.dataset.placement='join';badge!.hidden=false;
            action={type:'joinTabs',from:id,to:target};
            mark(previewed===target?shell!.querySelector('.canvas .pane-layout'):null,'right');
            return;
          }
          paneMarker?.remove();
          if(hit){
            const to=hit.id,after=hit.kind==='after';
            const ids = all.map((slot) => slot.dataset.tabSlot!),
              sourceIndex=ids.indexOf(id),targetIndex=ids.indexOf(to);
            all.forEach((slot, i) =>
              (slot.firstElementChild as HTMLElement).style.setProperty(
                "--slots",
                String(
                  slot.dataset.tabSlot === id ? 0 : slotOffset(i,sourceIndex,targetIndex,after),
                ),
              ),
            );
            action = {
              type: "reorder",
              kind: "tab",
              from: id,
              to,
              after,
            };
          }
          return;
        }
        resetSlots();
        arm(null);
        const hit = () => document.elementFromPoint(x, y)?.closest<HTMLElement>(".canvas .tree-leaf:not([data-clipped])");
        if (inside && !previewed && original !== id && live.current.s.selectedTab === id && hit())
          flushSync(() => live.current.previewTab(original));
        const pane =
          inside &&
          (replayPane ?? hit());
        if (pane && shell!.contains(pane) && canJoinCanvas(id,live.current.s.selectedTab,live.current.s.zooms?.[live.current.s.selectedTab]??null)) {
          const edge = hitEdge(pane,x,y);
          if (!edge) { paneMarker?.remove(); return; }
          previewed=live.current.s.selectedTab;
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
        const returning=hover===id && action?.type==='reorder';
        finish();
        if(!canceled && frame && drop){
          tearOff(frame,drop,live.current.s,id,live.current.send);
          return;
        }
        if(canceled && frame && floating && original!==live.current.s.selectedTab)live.current.previewTab(original);
        if (!canceled) {
          if (action) live.current.send(action);
          if (returning) live.current.send({ type:"select", id });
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
      if(desktopFrame())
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
