import { revealRow } from "../macos/scrollList";
import { followPointer } from "../macos/drag";
import type { RefObject } from "react";
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import {
  paneTitle,
  tabPinned,
  reorder,
  tabTitle,
  urlOf,
  type Action,
  type Tree,
  type Workspace,
} from "./workspace";

type Edge = "left" | "right" | "top" | "bottom";
export function floatDragPreview(el: HTMLElement) {
  if (el.showPopover) {
    el.popover = "manual";
    el.showPopover();
  }
}
export function paneEdge(x: number, y: number): Edge {
  if (Math.min(x, 1 - x) <= Math.min(y, 1 - y))
    return x <= 0.5 ? "left" : "right";
  return y <= 0.5 ? "top" : "bottom";
}
function thumbnail(tree: Tree): HTMLElement {
  const node = document.createElement("div");
  if ("axis" in tree) {
    node.className = "mini-split " + tree.axis;
    const first = thumbnail(tree.a),
      second = thumbnail(tree.b);
    first.style.flexGrow = String(tree.ratio);
    second.style.flexGrow = String(1 - tree.ratio);
    node.append(first, second);
  } else {
    node.className = "mini-page";
    node.textContent = paneTitle(urlOf(tree));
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
      const id = row.dataset.tabId!, original = live.current.s.active,
        box = row.getBoundingClientRect(),
        gx = startX - box.left,
        gy = startY - box.top;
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
        paneMarker.className = `drop-zone ${edge}`;
        if (paneMarker.parentElement !== host) host.append(paneMarker);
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
          const source = live.current.s.tabs.find((t) => t.id === id);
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
            thumbnail(source.tree),
          );
          document.body.append(outside);
          shell!.append(floating, badge);
          // Keep the grabbed capsule above both the scroll mask and the
          // window's rounded clip until the pointer actually leaves the window.
          floatDragPreview(floating);
          row!.dataset.lifted = "true";
          shell!.dataset.dragKind = "tab";
          shell!.dataset.dragId = id;
        }
        const win = shell!.getBoundingClientRect(),
          inside =
            x >= win.left && x < win.right && y >= win.top && y < win.bottom;
        const position = (el: HTMLElement, left: number, top: number) =>
          (el.style.transform = `translate(${left}px,${top}px)`);
        position(
          floating,
          x - gx - (floating.popover ? 0 : win.left),
          y - gy - (floating.popover ? 0 : win.top),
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
        outside!.style.left = `${x}px`;
        outside!.style.top = `${y}px`;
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
              y >= Math.max(viewport.top, r.top + dy + r.height * 0.2) &&
              y <= Math.min(viewport.bottom, r.bottom + dy - r.height * 0.2)
            );
          });
          if (center) {
            const target = center.dataset.tabSlot!;
            joinRow = center.firstElementChild as HTMLElement;
            joinRow.dataset.placement = "join";
            badge!.hidden = false;
            action = { type: "joinTabs", from: id, to: target };
            mark(previewed === target ? shell!.querySelector(".canvas .pane-layout") : null, "right");
            arm(target, 400);
            return;
          }
          paneMarker?.remove();
          const before = visible.find((slot) => {
            const r = slot.getBoundingClientRect();
            return y < r.top + r.height / 2;
          });
          const to = (before ?? visible.at(-1))?.dataset.tabSlot;
          if (to) {
            const ids = all.map((slot) => slot.dataset.tabSlot!),
              order = reorder(ids, id, to, !before);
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
              after: !before,
            };
          }
          returned = !!previewed;
          arm(returned ? "return" : "", 500);
          return;
        }
        resetSlots();
        arm("");
        const hit = () => document.elementFromPoint(x, y)?.closest<HTMLElement>(".canvas .tree-leaf:not([data-clipped])");
        if (inside && !previewed && original !== id && live.current.s.active === id && hit())
          flushSync(() => live.current.previewTab(original));
        const pane =
          inside &&
          (replayPane ?? hit());
        if (pane && shell!.contains(pane) && live.current.s.active !== id) {
          const r = pane.getBoundingClientRect();
          if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) {
            paneMarker?.remove();
            return;
          }
          const edge = paneEdge((x - r.left) / r.width, (y - r.top) / r.height);
          action = {
            type: "joinTabs",
            from: id,
            to: live.current.s.active,
            pane: pane.dataset.pane,
            edge,
          };
          mark(pane.querySelector(".pane"), edge);
          badge!.hidden = false;
        } else paneMarker?.remove();
      }
      const end = (canceled = false) => {
        finish();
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
      stop = followPointer(rows!, event, {
        threshold: 5,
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
