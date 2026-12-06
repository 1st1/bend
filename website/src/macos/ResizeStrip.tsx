import { useResizeDrag } from "./drag";

export function ResizeStrip({
  label,
  change,
}: {
  label: string;
  change: (n: number) => void;
}) {
  const drag = useResizeDrag();
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      className="resize-strip"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          change(e.key === "ArrowRight" ? 10 : -10);
        }
      }}
      onPointerDown={(e) => {
        const start = e.clientX;
        drag(e, {
          onMove: ({ x }) => change(x - start),
          onEnd: (_, canceled) => {
            if (canceled) change(0);
          },
        });
      }}
    />
  );
}
