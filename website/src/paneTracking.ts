import { floatDragPreview, paneEdge } from "./tabTracking";
import type { Action } from "./workspace";

export function trackPane(
  e: React.PointerEvent<HTMLButtonElement>,
  id: string,
  title: string,
  send: (a: Action) => void,
  miniature: () => HTMLElement,
) {
  if (e.button !== 0 || !e.isPrimary) return;
  const shell = e.currentTarget.closest<HTMLElement>(".browser")!,
    owner = shell.dataset.tab!,
    pointer = e.pointerId,
    x0 = e.clientX,
    y0 = e.clientY,
    handle = e.currentTarget;
  const controller = new AbortController(),
    opts = { signal: controller.signal, capture: true };
  let card: HTMLElement | undefined,
    row: HTMLElement | undefined,
    marker: HTMLElement | undefined,
    hover = "",
    timer = 0,
    action: Action | null = null,
    insertion:
      | { id: string; after: boolean; top: number; bottom: number }
      | undefined;
  function clean() {
    shell
      .querySelectorAll<HTMLElement>("[data-placement]")
      .forEach((el) => delete el.dataset.placement);
    shell
      .querySelectorAll<HTMLElement>("[data-tab-slot] > .tabrow")
      .forEach((el) => el.style.removeProperty("--slots"));
    marker?.remove();
    delete shell.dataset.livePane;
    shell.querySelector("[data-borrowed]")?.removeAttribute("data-borrowed");
  }
  function finish() {
    controller.abort();
    clearTimeout(timer);
    clean();
    card?.remove();
    row?.remove();
    if (shell.hasPointerCapture(pointer)) shell.releasePointerCapture(pointer);
    delete shell.dataset.dragKind;
    delete shell.dataset.dragId;
  }
  function update(ev: PointerEvent) {
    if (ev.pointerId !== pointer) return;
    const x = ev.clientX,
      y = ev.clientY;
    if (!card) {
      if (Math.hypot(x - x0, y - y0) < 5) return;
      card = miniature();
      shell.append(card);
      floatDragPreview(card);
      shell.setPointerCapture(pointer);
      shell.dataset.dragKind = "pane";
      shell.dataset.dragId = id;
    }
    clean();
    action = null;
    const frame = shell.getBoundingClientRect(),
      hit = document.elementFromPoint(x, y),
      sidebar = hit?.closest<HTMLElement>(".sidebar"),
      pane = hit?.closest<HTMLElement>(".canvas .tree-leaf");
    let nextHover = "";
    card.hidden = !!sidebar;
    card.style.transform = `translate(${x - (card.popover ? 0 : frame.left) - card.offsetWidth * 0.46}px,${y - (card.popover ? 0 : frame.top) - card.offsetHeight / 2}px)`;
    if (row) row.hidden = !sidebar;
    if (sidebar && shell.contains(sidebar)) {
      const slots = Array.from(
          sidebar.querySelectorAll<HTMLElement>("[data-tab-slot]"),
        ),
        list = sidebar.querySelector(".tablist")!.getBoundingClientRect();
      if (!row) {
        row = (slots[0]?.firstElementChild?.cloneNode(true) ??
          document.createElement("div")) as HTMLElement;
        row.removeAttribute("data-tab-id");
        row.className = "tabrow selected lifted-row";
        row.inert = true;
        row.ariaHidden = "true";
        const text = row.querySelector(".tab-select > span:nth-child(2)");
        if (text) text.textContent = title;
        else row.textContent = title;
        row.querySelector("small")?.remove();
        shell.append(row);
        floatDragPreview(row);
      }
      row.style.width = `${list.width}px`;
      row.style.transform = `translate(${x - (row.popover ? 0 : frame.left) - list.width / 2}px,${y - (row.popover ? 0 : frame.top) - row.offsetHeight / 2}px)`;
      if (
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
            Math.abs(y - (after ? r.bottom : r.top)) > 7 + r.height * 0.2
          )
            return false;
          const top = r.top + (after ? r.height + 7 : 0);
          insertion = {
            id: slot.dataset.tabSlot!,
            after,
            top: top - 7,
            bottom: top + r.height,
          };
          return true;
        });
      }
      const dest = hit?.closest<HTMLElement>("[data-tab-slot]");
      if (insertion) {
        const index =
          slots.findIndex((s) => s.dataset.tabSlot === insertion!.id) +
          Number(insertion.after);
        slots
          .slice(index)
          .forEach((s) =>
            (s.firstElementChild as HTMLElement).style.setProperty(
              "--slots",
              "1",
            ),
          );
        action = {
          type: "detach",
          id,
          anchor: insertion.id,
          after: insertion.after,
        };
      } else if (dest) {
        nextHover = dest.dataset.tabSlot!;
        if (nextHover !== owner) {
          (dest.firstElementChild as HTMLElement).dataset.placement = "join";
          action = {
            type: "movePane",
            from: id,
            to: dest.dataset.focus!,
            edge: "right",
          };
        }
      } else action = { type: "detach", id };
      if (shell.dataset.tab === owner && nextHover !== owner) {
        shell.dataset.livePane = id;
        shell
          .querySelector(`.canvas .tree-leaf[data-pane="${CSS.escape(id)}"]`)
          ?.setAttribute("data-borrowed", "");
      }
    } else {
      insertion = undefined;
      if (
        pane &&
        pane.dataset.pane !== id &&
        !shell.querySelector(".pane-tools [aria-label='Restore split layout']")
      ) {
        const r = pane.getBoundingClientRect(),
          edge = paneEdge((x - r.left) / r.width, (y - r.top) / r.height);
        action = { type: "movePane", from: id, to: pane.dataset.pane!, edge };
        marker ??= document.createElement("div");
        marker.className = `drop-zone ${edge}`;
        pane.querySelector(".pane")?.append(marker);
      }
    }
    if (nextHover !== hover) {
      clearTimeout(timer);
      hover = nextHover;
      if (hover && hover !== shell.dataset.tab) {
        if (hover === owner) send({ type: "select", id: owner });
        else
          timer = window.setTimeout(() => {
            delete shell.dataset.livePane;
            send({ type: "select", id: hover });
          }, 400);
      }
    }
  }
  window.addEventListener("pointermove", update, opts);
  window.addEventListener(
    "pointerup",
    (ev) => {
      if (ev.pointerId !== pointer) return;
      if (card) update(ev);
      finish();
      if (action) send(action);
    },
    opts,
  );
  window.addEventListener("pointercancel", finish, opts);
  window.addEventListener("blur", finish, { signal: controller.signal });
  window.addEventListener(
    "keydown",
    (ev) => {
      if (ev.key === "Escape") {
        if (card) handle.blur();
        finish();
      }
    },
    opts,
  );
}
