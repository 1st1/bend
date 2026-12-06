import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal } from "lucide-react";
import type { Tab, Workspace, Action } from "./workspace";
import { focused, urlOf } from "./workspace";
import shortcuts from "./generated/shortcuts.json";

type Point = { x: number; y: number };
type Entry = {
  label: string;
  run?: () => void;
  disabled?: boolean;
  keep?: boolean;
  divider?: boolean;
  shortcut?: string;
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
              {item.shortcut && <kbd>{item.shortcut}</kbd>}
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

export function TabMenu({
  tab,
  rows,
  s,
  at,
  close,
  send,
}: {
  tab: Tab;
  rows: Tab[];
  s: Workspace;
  at: Point;
  close: () => void;
  send: (a: Action) => void;
}) {
  const pane = focused(tab),
    url = urlOf(pane);
  const favorite = s.favorites.find((u) => s.favoritePanes[u] === pane.id);
  return (
    <ContextMenu
      at={at}
      label="Tab actions"
      onClose={close}
      entries={[
        {
          label: "New tab",
          shortcut: shortcuts.flat().find(([s]) => s === "New tab")?.[1],
          run: () => send({ type: "new", url: "bend://start" }),
        },
        {
          label: "Duplicate tab",
          run: () => send({ type: "duplicate", id: tab.id }),
        },
        {
          label: favorite ? "Remove from Favorites" : "Add to Favorites",
          disabled:
            !favorite && (url.startsWith("bend:") || s.favorites.length >= 9),
          run: () =>
            send({
              type: "favorite",
              url: favorite ?? url,
              pane: pane.id,
              add: !favorite,
            }),
        },
        {
          label: tab.pinned ? "Unpin tab" : "Pin tab",
          run: () => send({ type: "pin", id: tab.id }),
        },
        {
          label: "Close tab",
          shortcut: shortcuts.flat().find(([s]) => s === "Close tab")?.[1],
          divider: true,
          disabled: tab.pinned,
          run: () => send({ type: "closeTab", id: tab.id }),
        },
        ...[
          "Close All Other Tabs",
          "Close All Tabs Above",
          "Close All Tabs Below",
        ].map((label, group) => {
          const index = rows.indexOf(tab),
            targets = rows.filter(
              (t, i) =>
                !t.pinned &&
                (group === 0
                  ? i !== index
                  : group === 1
                    ? i < index
                    : i > index),
            );
          return {
            label,
            disabled: !targets.length,
            run: () => {
              if (targets.some((t) => t.id === s.active))
                send({ type: "select", id: tab.id });
              targets.forEach((t) => send({ type: "closeTab", id: t.id }));
            },
          };
        }),
      ]}
    />
  );
}

export function SiteMenu({
  url,
  host,
  send,
}: {
  url: string;
  host: string;
  send: (a: Action) => void;
}) {
  const [at, setAt] = useState<Point | null>(null),
    [sub, setSub] = useState("");
  const ref = useRef<HTMLButtonElement>(null),
    site = new URL(url),
    builtin = site.protocol === "bend:";
  const open = () => {
    const r = ref.current!.getBoundingClientRect();
    setSub("");
    setAt({ x: r.left, y: r.bottom + 3 });
  };
  const permissions = ["Camera", "Microphone", "Location"];
  const key = (p: string) => `bend-demo:${site.origin}:${p}`;
  const close = () => setAt(null);
  return (
    <>
      <button
        ref={ref}
        className="site-address"
        aria-label="Website permissions"
        title={`${site.host || url} — Website permissions`}
        disabled={builtin}
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={() => (at ? close() : open())}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!builtin) open();
        }}
      >
        <SlidersHorizontal size={12} />
        <span>{builtin ? url : host}</span>
      </button>
      {at && (
        <ContextMenu
          at={at}
          onClose={close}
          label="Website permissions"
          header={<strong>{sub || site.origin}</strong>}
          entries={
            sub === "Clear website data and history?"
              ? [
                  { label: "Cancel" },
                  {
                    label: "Clear",
                    run: () => send({ type: "clearSite", url }),
                  },
                ]
              : [
                  {
                    label:
                      site.protocol === "https:"
                        ? "HTTPS connection"
                        : "Not Secure — HTTP",
                    disabled: true,
                  },
                  ...(site.protocol === "https:"
                    ? [{ label: "View HTTPS Certificates…", disabled: true }]
                    : []),
                  ...permissions.map((p, i) => ({
                    label: p,
                    divider: i === 0,
                    choices: ["Ask", "Allow", "Block"].map((choice) => ({
                      label: choice,
                      checked:
                        choice === (sessionStorage.getItem(key(p)) ?? "Ask"),
                      run: () => sessionStorage.setItem(key(p), choice),
                    })),
                  })),
                  {
                    label: "Clear Website Data and History…",
                    divider: true,
                    keep: true,
                    run: () => setSub("Clear website data and history?"),
                  },
                ]
          }
        />
      )}
    </>
  );
}
