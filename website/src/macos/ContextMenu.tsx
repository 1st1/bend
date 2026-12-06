import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type Point = { x: number; y: number };
type Entry = {
  label: string;
  run?: () => void;
  disabled?: boolean;
  keep?: boolean;
  divider?: boolean;
  choices?: Entry[];
  checked?: boolean;
};
export function ContextMenu({
  at,
  label,
  entries,
  onClose,
  header,
  parent,
  back,
}: {
  at: Point;
  label: string;
  entries: Entry[];
  onClose: () => void;
  header?: ReactNode;
  parent?: DOMRect;
  back?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const search = useRef({ text: "", time: 0 });
  const [branch, setBranch] = useState<{
    item: Entry;
    rect: DOMRect;
    at: Point;
  } | null>(null);
  const expand = (item: Entry, el: HTMLElement) => {
    if (!item.choices) {
      setBranch(null);
      return;
    }
    if (item.label === branch?.item.label) return;
    const rect = el.getBoundingClientRect();
    setBranch({ item, rect, at: { x: rect.right + 2, y: rect.top - 5 } });
  };
  useLayoutEffect(() => {
    const menu = ref.current!,
      previous = document.activeElement;
    const box = menu.getBoundingClientRect();
    const x =
      parent && at.x + box.width > innerWidth - 4
        ? parent.left - box.width - 2
        : at.x;
    menu.style.left = `${Math.max(4, Math.min(x, innerWidth - box.width - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(at.y, innerHeight - box.height - 4))}px`;
    const material = menu.previousElementSibling as HTMLElement;
    const sync = () =>
      Object.assign(material.style, {
        left: menu.style.left,
        top: menu.style.top,
        width: `${menu.offsetWidth}px`,
        height: `${menu.offsetHeight}px`,
      });
    const observer = new ResizeObserver(sync);
    observer.observe(menu);
    sync();
    menu.focus({ preventScroll: true });
    function outside(e: Event) {
      if (!(e.target as Element).closest(".workspace-menu")) onClose();
    }
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("blur", onClose);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("blur", onClose);
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        menu.contains(document.activeElement)
      )
        previous.focus({ preventScroll: true });
    };
  }, [at]);
  return createPortal(
    <>
      <div className="menu-material" aria-hidden="true" />
      <div
        ref={ref}
        role="menu"
        tabIndex={-1}
        aria-label={label}
        className={"workspace-menu" + (parent ? " submenu" : "")}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (back && (e.key === "Escape" || e.key === "ArrowLeft")) {
            e.preventDefault();
            back();
            return;
          }
          if (e.key === "Escape" || e.key === "Tab") {
            e.preventDefault();
            onClose();
            return;
          }
          const items = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>(
              "button:enabled",
            ),
          );
          if (/^\S$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
            const now = performance.now();
            search.current.text =
              (now - search.current.time < 600 ? search.current.text : "") +
              e.key.toLowerCase();
            search.current.time = now;
            items
              .find((el) =>
                el.ariaLabel?.toLowerCase().startsWith(search.current.text),
              )
              ?.focus();
          }
          if (e.key === "ArrowRight") {
            const el = document.activeElement as HTMLButtonElement,
              item = entries.find((v) => v.label === el.ariaLabel);
            if (item?.choices) {
              e.preventDefault();
              expand(item, el);
            }
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            items[
              (items.indexOf(document.activeElement as HTMLButtonElement) +
                (e.key === "ArrowDown" ? 1 : -1) +
                items.length) %
                items.length
            ]?.focus();
          }
        }}
      >
        {header}
        {entries.map((item) => (
          <div key={item.label}>
            {item.divider && <hr role="separator" />}
            <button
              role={item.checked === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={item.checked}
              aria-haspopup={item.choices ? "menu" : undefined}
              data-expanded={branch?.item.label === item.label || undefined}
              aria-label={item.label}
              disabled={item.disabled}
              onPointerMove={(e) => {
                if (!item.disabled) {
                  e.currentTarget.focus({ preventScroll: true });
                  expand(item, e.currentTarget);
                }
              }}
              onClick={(e) => {
                if (item.choices) {
                  expand(item, e.currentTarget);
                  return;
                }
                if (!item.keep) onClose();
                item.run?.();
              }}
            >
              {item.label}
              {item.choices && <span aria-hidden="true">›</span>}
            </button>
          </div>
        ))}
        {branch && (
          <ContextMenu
            label={branch.item.label}
            at={branch.at}
            parent={branch.rect}
            entries={branch.item.choices!}
            onClose={onClose}
            back={() => {
              setBranch(null);
              ref.current
                ?.querySelector<HTMLButtonElement>("[data-expanded]")
                ?.focus();
            }}
          />
        )}
      </div>
    </>,
    document.body,
  );
}
