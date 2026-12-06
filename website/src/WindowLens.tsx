import { memo, useEffect, useRef } from "react";
import normal from "./materials/capsule.png?inline";

import { createWindowGL } from "./materials/windowGL";
export const wallpaper = `${import.meta.env.BASE_URL}golden-gate.jpg`;

// SVG backdrop references are an optional enhancement, unlike SVG images.
// Keep the definition mounted (display:none prevents filter resolution in
// some engines). Only the small control rim uses it, never an entire window.
export const ControlLens = memo(function ControlLens() {
  return (
    <svg
      width="0"
      height="0"
      className="control-lens-def"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter
          id="bend-header-lens"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodColor="#80ed80" result="normal" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="normal"
            xChannelSelector="R"
            yChannelSelector="G"
            scale="-23"
            result="bent"
          />
          <feFlood
            ref={(node) => {
              if (node)
                node.setAttribute(
                  "y",
                  String(
                    parseFloat(
                      getComputedStyle(node).getPropertyValue(
                        "--bend-pane-header-height",
                      ),
                    ) - 3,
                  ),
                );
            }}
            height="18"
            floodColor="white"
            result="lip"
          />
          <feGaussianBlur in="lip" stdDeviation="0 2" result="falloff" />
          <feComposite in="bent" in2="falloff" operator="in" result="rim" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="rim" />
          </feMerge>
        </filter>
        <filter
          id="bend-control-lens"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={normal}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="normal"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="normal"
            xChannelSelector="R"
            yChannelSelector="G"
            scale="12"
          />
        </filter>
      </defs>
    </svg>
  );
});

// A single canvas lives inside the actual window clip. Its backing is the
// opt-in GPU enhancement; no WebGL, no visible stage or reduced transparency
// leaves the ordinary CSS material in place.
export const WindowLens = memo(function WindowLens({
  opaque,
}: {
  opaque: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current,
      glass = canvas?.parentElement,
      stage = glass
        ?.closest(".stage")
        ?.querySelector<HTMLElement>(".stage-grain");
    if (!canvas || !glass || !stage || typeof ResizeObserver === "undefined")
      return;
    const image = new Image(),
      reduce = matchMedia("(prefers-reduced-transparency: reduce)");
    let renderer: ReturnType<typeof createWindowGL> = null,
      visible = typeof IntersectionObserver === "undefined",
      frame = 0,
      geometry = "",
      failed = false,
      lost = false;
    const paint = () => {
      frame = 0;
      if (!visible || lost || failed || reduce.matches) return;
      const bg = stage.getBoundingClientRect(),
        box = glass.getBoundingClientRect();
      if (!bg.width || !bg.height || !box.width || !box.height) return;
      if (!image.src) {
        image.src = wallpaper;
        return;
      }
      if (!image.complete || !image.naturalWidth) return;
      if (!renderer) {
        renderer = createWindowGL(canvas, image);
        if (!renderer) {
          failed = true;
          return;
        }
      }
      const radius =
        parseFloat(
          getComputedStyle(glass).getPropertyValue("--curve-extent"),
        ) || 20;
      const active = glass.querySelector<HTMLElement>(
        ".tabrow.selected:not([data-lifted]):not(.lifted-row), .favorite-grid .chosen",
      );
      const tab = active?.getBoundingClientRect(),
        clip = active
          ?.closest(".tablist,.favorite-grid")
          ?.getBoundingClientRect();
      const tabRadius = active
        ? parseFloat(getComputedStyle(active).borderTopLeftRadius)
        : 0;
      const next = [
        box.width,
        box.height,
        box.left - bg.left,
        box.top - bg.top,
        bg.width,
        bg.height,
        devicePixelRatio,
        radius,
        tabRadius,
        tab && [tab.x - box.x, tab.y - box.y, tab.width, tab.height],
        clip && [clip.x - box.x, clip.y - box.y, clip.width, clip.height],
      ].join(",");
      if (geometry === next) return;
      geometry = next;
      renderer.paint(bg, box, radius, tabRadius, tab, clip);
      canvas.dataset.renderer = "webgl";
    };
    const schedule = () => {
      if (visible && !lost && !failed && !reduce.matches && !frame)
        frame = requestAnimationFrame(paint);
    };
    const reset = (releaseContext = false) => {
      geometry = "";
      delete canvas.dataset.renderer;
      renderer?.dispose(releaseContext);
      renderer = null;
    };
    const pref = () => {
      if (reduce.matches) {
        reset();
        canvas.width = canvas.height = 1;
      } else schedule();
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      renderer = null;
      geometry = "";
      delete canvas.dataset.renderer;
    };
    const restored = () => {
      lost = false;
      failed = false;
      schedule();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", restored);
    const ro = new ResizeObserver(schedule);
    ro.observe(stage);
    ro.observe(glass);
    // Watch only the sidebar lists, not the transcript, player clock or pages.
    // Scrolling a long list changes both the optical centre and its scissor.
    const rows = new MutationObserver(schedule);
    const listSize = new ResizeObserver(schedule);
    const bindLists = () => {
      rows.disconnect();
      listSize.disconnect();
      for (const list of glass.querySelectorAll(".tablist,.favorite-grid")) {
        rows.observe(list, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["class", "data-lifted"],
        });
        listSize.observe(list);
      }
      schedule();
    };
    const shell = new MutationObserver(bindLists);
    shell.observe(glass, { childList: true });
    bindLists();
    const scroll = (event: Event) => {
      if (event.target instanceof Element && event.target.matches(".tablist"))
        schedule();
    };
    glass.addEventListener("scroll", scroll, true);
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            if (visible) schedule();
            else {
              cancelAnimationFrame(frame);
              frame = 0;
            }
          });
    image.onload = schedule;
    io?.observe(glass);
    reduce.addListener(pref);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      io?.disconnect();
      ro.disconnect();
      shell.disconnect();
      rows.disconnect();
      listSize.disconnect();
      glass.removeEventListener("scroll", scroll, true);
      reduce.removeListener(pref);
      image.onload = null;
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", restored);
      reset(true);
      canvas.width = canvas.height = 1;
    };
  }, [opaque]);
  return opaque ? null : (
    <canvas
      className="window-optics"
      ref={ref}
      width="1"
      height="1"
      aria-hidden="true"
    />
  );
});
