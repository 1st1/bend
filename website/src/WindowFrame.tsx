import { useLayoutEffect, useRef } from "react";

// Use the same cubic as the window clip, including on resize. A second
// rounded-rect border would turn away from the silhouette at the corners.
export function WindowFrame() {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = ref.current!,
      frame = svg.parentElement!;
    function size() {
      const { width: w, height: h } = frame.getBoundingClientRect();
      const css = getComputedStyle(frame);
      const r = parseFloat(css.getPropertyValue("--curve-extent")),
        k = parseFloat(css.getPropertyValue("--curve-handle"));
      svg
        .querySelector("path")
        ?.setAttribute(
          "d",
          `M${r} 0 H${w - r} c${k} 0 ${r} ${r - k} ${r} ${r} V${h - r} c0 ${k} ${k - r} ${r} ${-r} ${r} H${r} c${-k} 0 ${-r} ${k - r} ${-r} ${-r} V${r} C0 ${r - k} ${r - k} 0 ${r} 0 Z`,
        );
    }
    size();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", size);
      return () => window.removeEventListener("resize", size);
    }
    const observer = new ResizeObserver(size);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  return (
    <svg
      className="window-frame"
      ref={ref}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <path id="bend-window-silhouette" />
        <filter id="bend-soft-rim" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation=".5" />
        </filter>
      </defs>
      <use
        href="#bend-window-silhouette"
        stroke="white"
        strokeOpacity=".13"
        strokeWidth="2.6"
        filter="url(#bend-soft-rim)"
      />
      <use href="#bend-window-silhouette" stroke="#241d18" strokeOpacity=".35" strokeWidth=".9" />
    </svg>
  );
}
