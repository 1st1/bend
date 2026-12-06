import { useLayoutEffect, useRef } from "react";

// The document still scrolls behind the glass. Only its native scrollbar
// has a shorter viewport, beginning at the bottom of the pane title bar.
export function ScrollRail({
  contentKey,
  sidebar = false,
}: {
  contentKey: string;
  sidebar?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rail = ref.current!,
      spacer = rail.firstElementChild as HTMLElement;
    const body = rail.previousElementSibling as HTMLElement;
    const frame = body.querySelector("iframe");
    let unbind = () => {};
    function bind() {
      unbind();
      const doc = frame?.contentDocument;
      const scroller = (doc?.scrollingElement ?? body) as HTMLElement;
      const events = doc ?? scroller;
      let thumbHeight = 0,
        thumbTop = 0,
        grab = 0;
      const paintThumb = () => {
        if (!sidebar) return;
        const height = rail.clientHeight,
          range = scroller.scrollHeight - scroller.clientHeight;
        thumbHeight = Math.min(
          height,
          Math.max(
            20,
            (height * scroller.clientHeight) /
              Math.max(1, scroller.scrollHeight),
          ),
        );
        thumbTop = range
          ? ((height - thumbHeight) * scroller.scrollTop) / range
          : 0;
        spacer.style.setProperty("--thumb-height", `${thumbHeight}px`);
        spacer.style.setProperty("--thumb-y", `${rail.scrollTop + thumbTop}px`);
      };
      const sync = () => {
        if (Math.abs(rail.scrollTop - scroller.scrollTop) > 0.5)
          rail.scrollTop = scroller.scrollTop;
        paintThumb();
      };
      const fromRail = () => {
        if (Math.abs(scroller.scrollTop - rail.scrollTop) > 0.5)
          scroller.scrollTop = rail.scrollTop;
        paintThumb();
      };
      const down = (e: PointerEvent) => {
        if (e.button !== 0) return;
        const y = e.clientY - rail.getBoundingClientRect().top;
        if (y < thumbTop || y > thumbTop + thumbHeight) {
          rail.scrollTop += (y < thumbTop ? -1 : 1) * scroller.clientHeight;
          return;
        }
        grab = y - thumbTop;
        rail.setPointerCapture(e.pointerId);
        e.preventDefault();
      };
      const move = (e: PointerEvent) => {
        if (rail.hasPointerCapture(e.pointerId))
          rail.scrollTop =
            ((e.clientY - rail.getBoundingClientRect().top - grab) *
              (scroller.scrollHeight - scroller.clientHeight)) /
            Math.max(1, rail.clientHeight - thumbHeight);
      };
      const size = () => {
        const range = scroller.scrollHeight - scroller.clientHeight;
        rail.style.visibility = range > 0 ? "visible" : "hidden";
        spacer.style.height = `${rail.clientHeight + range}px`;
        sync();
      };
      const ro = new ResizeObserver(size);
      for (const el of [rail, body, doc?.body, scroller.firstElementChild])
        if (el) ro.observe(el);
      size();
      events.addEventListener("scroll", sync);
      rail.addEventListener("scroll", fromRail);
      if (sidebar) {
        rail.addEventListener("pointerdown", down);
        rail.addEventListener("pointermove", move);
      }
      unbind = () => {
        ro.disconnect();
        events.removeEventListener("scroll", sync);
        rail.removeEventListener("scroll", fromRail);
        rail.removeEventListener("pointerdown", down);
        rail.removeEventListener("pointermove", move);
      };
    }
    bind();
    frame?.addEventListener("load", bind);
    return () => {
      frame?.removeEventListener("load", bind);
      unbind();
    };
  }, [contentKey, sidebar]);
  return (
    <div
      ref={ref}
      className={sidebar ? "sidebar-scroll-rail" : "pane-scroll-rail"}
      tabIndex={-1}
      aria-hidden="true"
    >
      <div />
    </div>
  );
}
