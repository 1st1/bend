import { useLayoutEffect, useRef } from "react";

// The document still scrolls behind the glass. Only its native scrollbar
// has a shorter viewport, beginning at the bottom of the pane title bar.
export function ScrollRail({ contentKey }: { contentKey: string }) {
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
      const sync = () => {
        if (Math.abs(rail.scrollTop - scroller.scrollTop) > 0.5)
          rail.scrollTop = scroller.scrollTop;
      };
      const fromRail = () => {
        if (Math.abs(scroller.scrollTop - rail.scrollTop) > 0.5)
          scroller.scrollTop = rail.scrollTop;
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
      unbind = () => {
        ro.disconnect();
        events.removeEventListener("scroll", sync);
        rail.removeEventListener("scroll", fromRail);
      };
    }
    bind();
    frame?.addEventListener("load", bind);
    return () => {
      frame?.removeEventListener("load", bind);
      unbind();
    };
  }, [contentKey]);
  return (
    <div
      ref={ref}
      className="pane-scroll-rail"
      tabIndex={-1}
      aria-hidden="true"
    >
      <div />
    </div>
  );
}
