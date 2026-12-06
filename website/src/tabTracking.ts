import type { RefObject } from "react";
import { useEffect, useRef } from "react";
import {
  paneTitle,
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

// Pointer capture, not HTML drag-and-drop: the system drag ghost cannot
// change from a grabbed row into a join badge or a detached thumbnail.
export function useTabTracking(
  list: RefObject<HTMLDivElement | null>,
  s: Workspace,
  send: (a: Action) => void,
  previewTab: (id: string) => void,
  cancelTooltip: () => void,
) {
  const live = useRef({ s, send, previewTab, cancelTooltip });
  live.current = { s, send, previewTab, cancelTooltip };
  const suppress = useRef(false);
  useEffect(() => {
    const rows = list.current,
      shell = rows?.closest<HTMLElement>(".browser");
    if (!rows || !shell) return;
    const sidebar = rows.closest("aside")!;
    let stop: (() => void) | undefined;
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
      stop?.();
      suppress.current = false;
      const id = row.dataset.tabId!,
        pointer = event.pointerId,
        startX = event.clientX,
        startY = event.clientY,
        box = row.getBoundingClientRect(),
        gx = startX - box.left,
        gy = startY - box.top;
      const controller = new AbortController(),
        opts = { signal: controller.signal, capture: true };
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
            live.current.previewTab(target);
            previewed = key === "return" ? "" : target;
          }, delay);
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
        controller.abort();
        clearTimeout(timer);
        stop = undefined;
        if (!floating) return;
        if (rows!.hasPointerCapture(pointer))
          rows!.releasePointerCapture(pointer);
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
      stop = finish;
      function update(e: PointerEvent) {
        if (e.pointerId !== pointer) return;
        if (!row!.isConnected) {
          finish();
          return;
        }
        const x = e.clientX,
          y = e.clientY;
        if (!floating) {
          if (Math.hypot(x - startX, y - startY) < 5) return;
          const source = live.current.s.tabs.find((t) => t.id === id);
          if (!source) {
            finish();
            return;
          }
          live.current.cancelTooltip();
          live.current.send({ type: "select", id });
          suppress.current = true;
          rows!.setPointerCapture(pointer);
          floating = row!.cloneNode(true) as HTMLElement;
          floating.removeAttribute("data-tab-id");
          floating.className = "tabrow selected lifted-row";
          floating.classList.toggle("pinned",source.pinned);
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
        position(badge!, x - win.left + 12, y - win.top + 12);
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
        paneMarker?.remove();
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
            arm(target, 400);
            return;
          }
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
        const pane =
          inside &&
          document.elementFromPoint(x, y)?.closest<HTMLElement>(".tree-leaf");
        if (pane && shell!.contains(pane) && live.current.s.active !== id) {
          const r = pane.getBoundingClientRect(),
            edge = paneEdge((x - r.left) / r.width, (y - r.top) / r.height);
          action = {
            type: "joinTabs",
            from: id,
            to: live.current.s.active,
            pane: pane.dataset.pane,
            edge,
          };
          paneMarker ??= document.createElement("div");
          paneMarker.className = `drop-zone ${edge}`;
          pane.querySelector(".pane")?.append(paneMarker);
          badge!.hidden = false;
        }
      }
      window.addEventListener("pointermove", update, opts);
      window.addEventListener(
        "pointerup",
        (e) => {
          if (e.pointerId !== pointer) return;
          if (floating) update(e);
          finish();
          if (returned) live.current.send({ type: "select", id });
          if (action) live.current.send(action);
        },
        opts,
      );
      window.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Escape") {
            finish();
          }
        },
        opts,
      );
      window.addEventListener("pointercancel", finish, opts);
      window.addEventListener("blur", finish, { signal: controller.signal });
    }
    rows.addEventListener("pointerdown", press);
    const click = (e: MouseEvent) => {
      if (suppress.current && e.detail) {
        suppress.current = false;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    rows.addEventListener("click", click, true);
    return () => {
      stop?.();
      rows.removeEventListener("pointerdown", press);
      rows.removeEventListener("click", click, true);
    };
  }, [list]);
}
