import { useId, useLayoutEffect, useRef } from "react";

// Use the same cubic as the window clip, including on resize. A second
// rounded-rect border would turn away from the silhouette at the corners.
export function WindowFrame() {
  const id = useId(),
    silhouette = `${id}-frame`,
    clip = `${id}-clip`,
    light = `${id}-light`;
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = ref.current!,
      frame = svg.parentElement!;
    function size() {
      const w = frame.offsetWidth, h = frame.offsetHeight;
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
        <path id={silhouette} />
        <clipPath id={clip}>
          <use href={`#${silhouette}`} />
        </clipPath>
        <linearGradient
          id={light}
          x2="0"
          y2="16"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="white" stopOpacity=".29" />
          <stop offset="1" stopColor="white" stopOpacity=".045" />
        </linearGradient>
      </defs>
      <use
        href={`#${silhouette}`}
        stroke={`url(#${light})`}
        strokeWidth="3"
        clipPath={`url(#${clip})`}
      />
      <use href={`#${silhouette}`} stroke="black" strokeOpacity=".78" strokeWidth="1" clipPath={`url(#${clip})`} />
    </svg>
  );
}
