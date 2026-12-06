import { useEffect, useRef } from "react";

type Options = {
  threshold?: number;
  onMove: (event: PointerEvent) => void;
  onEnd: (event: PointerEvent, canceled: boolean) => void;
};

// A lifted tab, pane or favorite must not activate its button on release.
function swallowDragClick(id: number) {
  const guard = new AbortController();
  const opts = { capture: true, signal: guard.signal };
  document.addEventListener("pointerdown", () => guard.abort(), opts);
  document.addEventListener(
    "click",
    (e) => {
      if (!e.detail || ("pointerId" in e && e.pointerId !== id)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      guard.abort();
    },
    opts,
  );
}

export function followPointer(
  el: HTMLElement,
  down: PointerEvent,
  options: Options,
) {
  const id = down.pointerId,
    threshold = options.threshold ?? 0;
  const listeners = new AbortController();
  const opts = { capture: true, signal: listeners.signal };
  let active = !threshold,
    frame = 0,
    latest = down;
  const flush = () => {
    frame = 0;
    options.onMove(latest);
  };
  const end = (e: PointerEvent, canceled: boolean) => {
    if (e.pointerId !== id || listeners.signal.aborted) return;
    listeners.abort();
    cancelAnimationFrame(frame);
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    if (active && threshold) swallowDragClick(id);
    if (
      !canceled &&
      active &&
      (latest !== down ||
        e.clientX !== down.clientX ||
        e.clientY !== down.clientY)
    ) {
      options.onMove(e);
    }
    options.onEnd(e, canceled);
  };
  const cancel = () => end(latest, true);
  if (active) el.setPointerCapture(id);
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId !== id) return;
      latest = e;
      if (!active) {
        if (
          Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <
          threshold
        )
          return;
        el.setPointerCapture(id);
        active = true;
      }
      frame ||= requestAnimationFrame(flush);
    },
    opts,
  );
  window.addEventListener("pointerup", (e) => end(e, false), opts);
  window.addEventListener("pointercancel", (e) => end(e, true), opts);
  el.addEventListener(
    "lostpointercapture",
    (e) => {
      if (e.target === el) end(e, true);
    },
    opts,
  );
  window.addEventListener("blur", cancel, { signal: listeners.signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cancel();
    },
    opts,
  );
  return cancel;
}

export function useDrag() {
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);
  return (e: React.PointerEvent<HTMLElement>, options: Options) => {
    if (!e.isPrimary || e.button !== 0) return;
    cancel.current?.();
    cancel.current = followPointer(e.currentTarget, e.nativeEvent, {
      ...options,
      onEnd: (ev, canceled) => {
        cancel.current = undefined;
        options.onEnd(ev, canceled);
      },
    });
  };
}

export function useResizeDrag() {
  const drag = useDrag();
  return (e: React.PointerEvent<HTMLElement>, options: Options) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    // Programmatic focus can inherit :focus-visible from the previous keyboard
    // target. Keep arrow-key resizing, without painting the ring after a drag.
    if (!handle.hasAttribute("data-pointer-resize")) {
      const listeners = new AbortController();
      const restore = () => {
        handle.removeAttribute("data-pointer-resize");
        listeners.abort();
      };
      handle.dataset.pointerResize = "";
      handle.addEventListener("blur", restore, { signal: listeners.signal });
      handle.addEventListener("keydown", restore, { signal: listeners.signal });
    }
    handle.focus({ preventScroll: true });
    const shell =
      e.currentTarget.closest<HTMLElement>("[data-macos-window]") ??
      e.currentTarget;
    shell.dataset.resizing = "";
    drag(e, {
      ...options,
      onEnd: (event, canceled) => {
        delete shell.dataset.resizing;
        options.onEnd(event, canceled);
      },
    });
  };
}
