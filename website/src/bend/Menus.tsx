import { useState, useRef } from "react";
import { ContextMenu, type Point } from "../macos/ContextMenu";
import { SlidersHorizontal } from "lucide-react";
import type { Tab, Workspace, Action } from "./workspace";
import { focused, tabPinned, urlOf } from "./workspace";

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
          label: tabPinned(tab) ? "Unpin tab" : "Pin tab",
          run: () => send({ type: "pin", id: tab.id }),
        },
        {
          label: "Close tab",
          divider: true,
          disabled: tabPinned(tab),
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
                !tabPinned(t) &&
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
