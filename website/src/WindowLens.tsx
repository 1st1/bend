import { memo, useEffect, useRef } from "react";
import normal from "./materials/capsule.png?inline";

const wallpaper = `${import.meta.env.BASE_URL}golden-gate.jpg`;
const radius = 30;
const bevel = 9;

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

// The desktop is a known, stationary photograph. Sample it, not the DOM:
// videos, text and cross-origin frames never need to be copied to a canvas.
function attachRefractedEdges(layer: HTMLElement, glass: HTMLElement) {
  const image = new Image();
  const tiles = Array.from(layer.querySelectorAll("canvas"));
  let source: ImageData | undefined,
    frame = 0,
    stopped = false,
    visible = typeof IntersectionObserver === "undefined",
    lastGeometry = "";
  function paint() {
    frame = 0;
    if (!source || stopped) return;
    const stage = layer.getBoundingClientRect(),
      win = glass.getBoundingClientRect();
    const w = Math.round(win.width),
      h = Math.round(win.height);
    if (!stage.width || !stage.height || w < radius * 2 || h < radius * 2)
      return;
    const left = win.left - stage.left,
      top = win.top - stage.top;
    const geometry = [w, h, left, top, stage.width, stage.height].join(",");
    if (lastGeometry === geometry) return;
    lastGeometry = geometry;
    const scale = Math.max(
      stage.width / image.naturalWidth,
      stage.height / image.naturalHeight,
    );
    const sw = image.naturalWidth * scale,
      sh = image.naturalHeight * scale;
    // Same cover crop and object position as the underlying wallpaper.
    const ox = (stage.width - sw) * 0.58,
      oy = stage.height - sh;
    const { data, width: tw, height: th } = source;
    const band = Math.ceil(radius);
    const rects = [
      [0, 0, w, band],
      [0, h - band, w, band],
      [0, band, bevel, h - 2 * band],
      [w - bevel, band, bevel, h - 2 * band],
    ];
    for (const [i, tile] of tiles.entries()) {
      const [x, y, width, height] = rects[i];
      tile.style.left = `${left + x}px`;
      tile.style.top = `${top + y}px`;
      tile.style.width = `${width}px`;
      tile.style.height = `${height}px`;
      // One sample per CSS pixel is enough under the frosted surface. Never
      // allocate a viewport-sized or Retina-sized framebuffer.
      tile.width = width;
      tile.height = height;
      const ctx = tile.getContext("2d");
      if (!ctx) continue;
      const pixels = ctx.createImageData(width, height);
      for (let j = 0; j < height; j++)
        for (let k = 0; k < width; k++) {
          const px = x + k + 0.5,
            py = y + j + 0.5,
            ax = px - w / 2,
            ay = py - h / 2;
          const qx = Math.abs(ax) - w / 2 + radius,
            qy = Math.abs(ay) - h / 2 + radius;
          const cx = Math.max(0, qx),
            cy = Math.max(0, qy);
          if (Math.max(qx, qy) <= radius - bevel && !(cx && cy)) continue;
          const length = cx && cy ? Math.sqrt(cx * cx + cy * cy) : cx + cy;
          const depth = radius - length - Math.min(Math.max(qx, qy), 0);
          if (depth < 0 || depth >= bevel) continue;
          const nx = Math.sign(ax) * (length ? cx / length : +(qx > qy));
          const ny = Math.sign(ay) * (length ? cy / length : +(qy >= qx));
          // A convex lip magnifies the desktop just inside the silhouette. The
          // displacement and coverage both taper to zero at the flat interior.
          const slope = 1 - depth / bevel,
            shift = 18 * slope * slope;
          const u = Math.max(
            0,
            Math.min(
              tw - 1,
              Math.round(((left + px - nx * shift - ox) * tw) / sw),
            ),
          );
          const v = Math.max(
            0,
            Math.min(
              th - 1,
              Math.round(((top + py - ny * shift - oy) * th) / sh),
            ),
          );
          const s = 4 * (v * tw + u),
            d = 4 * (j * width + k);
          pixels.data[d] = data[s];
          pixels.data[d + 1] = data[s + 1];
          pixels.data[d + 2] = data[s + 2];
          pixels.data[d + 3] =
            255 * Math.min(1, depth) * Math.min(1, bevel - depth);
        }
      ctx.putImageData(pixels, 0, 0);
    }
  }
  const schedule = () => {
    if (visible && !frame && source) frame = requestAnimationFrame(paint);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(layer);
  observer.observe(glass);
  image.onload = () => {
    if (stopped) return;
    const thumb = document.createElement("canvas");
    thumb.width = 512;
    thumb.height = Math.max(
      1,
      Math.round((512 * image.naturalHeight) / image.naturalWidth),
    );
    const ctx = thumb.getContext("2d");
    if (!ctx) return;
    try {
      ctx.drawImage(image, 0, 0, thumb.width, thumb.height);
      source = ctx.getImageData(0, 0, thumb.width, thumb.height);
    } catch {
      return;
    }
    schedule();
  };
  // Defer the readback until the tour is on screen; scrolling away and back
  // reuses the painted strips when neither the window nor its backdrop moved.
  const visibility =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          if (visible) {
            if (!image.src) image.src = wallpaper;
            schedule();
          } else {
            cancelAnimationFrame(frame);
            frame = 0;
          }
        });
  if (visibility) visibility.observe(layer);
  else image.src = wallpaper;
  return () => {
    stopped = true;
    observer.disconnect();
    visibility?.disconnect();
    cancelAnimationFrame(frame);
    image.onload = null;
    for (const tile of tiles) tile.width = tile.height = 0;
  };
}

export const WindowLens = memo(function WindowLens({
  opaque,
}: {
  opaque: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = ref.current,
      glass = layer?.nextElementSibling;
    if (
      opaque ||
      !layer ||
      !(glass instanceof HTMLElement) ||
      typeof ResizeObserver === "undefined"
    )
      return;
    const reduced = matchMedia("(prefers-reduced-transparency: reduce)");
    let release: (() => void) | undefined;
    const update = () => {
      release?.();
      release = undefined;
      if (!reduced.matches) release = attachRefractedEdges(layer, glass);
    };
    update();
    reduced.addListener(update);
    return () => {
      reduced.removeListener(update);
      release?.();
    };
  }, [opaque]);
  return (
    <div
      className="stage-grain"
      ref={ref}
      style={{ backgroundImage: `url("${wallpaper}")` }}
      aria-hidden="true"
    >
      {!opaque &&
        [0, 1, 2, 3].map((i) => (
          <canvas className="lens-edge" key={i} width={0} height={0} />
        ))}
    </div>
  );
});
