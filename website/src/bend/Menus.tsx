import {mayFavorite} from "./sessionHost";
import { closeGroupIDs, closeMember } from "./generated/sidebar-policy";
import { useState, useRef } from "react";
import { ContextMenu, type Point } from "../macos/ContextMenu";
import { SlidersHorizontal } from "lucide-react";
import type { Tab, Workspace, Action } from "./workspace";
import { focused, tabPinned, urlOf } from "./workspace";

import native from "./generated/actions.json";

// Dispatch is platform-specific. Titles, separators and item order come from Swift.
export function tabActions(tab: Tab, rows: Tab[], s: Workspace, send: (a: Action) => void) {
  const pane = focused(tab), url = urlOf(pane), pinned = tabPinned(tab);
  const saved = s.favorites.find(f=>f.id===pane.favoriteID)?.id;
  const full = s.favorites.length >= native.favoriteLimit;
  const key = `${+pinned}${+!!saved}${+full}` as keyof typeof native.menus;
  const anchor = rows.indexOf(tab);
  const canFavorite=mayFavorite(s,tab.id);
  const bindings: Record<string, (() => void) | undefined> = {
    newTab: () => send({type:"new",url:"bend://start"}),
    duplicate: () => send({type:"duplicate",id:tab.id}),
    favorite: saved || canFavorite
      ? () => send({type:"favorite",url:saved ?? url,pane:pane.id,add:!saved}) : undefined,
    pinTab: () => send({type:"pin",id:tab.id}),
    close: pinned ? undefined : () => send({type:"closeTab",id:tab.id}),
    returnPinned: pane.pinnedAddress && pane.pinnedAddress !== url ? () => {
      send({type:"select",id:tab.id}); send({type:"navigate",url:pane.pinnedAddress!});
    } : undefined,
  };
  for (const id of closeGroupIDs) {
    const targets = rows.filter((t,i) => closeMember(id,anchor,i,tabPinned(t)));
    if (targets.length) bindings[id] = () => {
      if (targets.some(t=>t.id===s.selectedTab)) send({type:"select",id:tab.id});
      targets.reverse().forEach(t=>send({type:"closeTab",id:t.id}));
    };
  }
  return native.menus[key].map(({id,title,divider}) => ({id,label:title,divider,run:bindings[id],disabled:!bindings[id]}));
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
  return <ContextMenu at={at} label="Tab actions" onClose={close} entries={tabActions(tab,rows,s,send)} />;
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
    [confirmClear, setConfirmClear] = useState(false);
  const ref = useRef<HTMLButtonElement>(null),
    site = new URL(url),
    builtin = site.protocol === "bend:";
  const open = () => {
    const r = ref.current!.getBoundingClientRect();
    setConfirmClear(false);
    setAt({ x: r.left, y: r.bottom + 3 });
  };
  const {permissions,siteMenu:labels} = native;
  const key = (p: string) => `bend-demo:${site.origin}:${p}`;
  const close = () => setAt(null);
  return (
    <>
      <button
        ref={ref}
        className="site-address"
        aria-label={labels.title}
        title={`${site.host || url} — ${labels.title}`}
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
          label={labels.title}
          header={<strong>{confirmClear ? labels.confirmClear : site.origin}</strong>}
          entries={
            confirmClear
              ? [
                  { label: labels.cancel },
                  {
                    label: labels.clear,
                    run: () => send({ type: "clearSite", url }),
                  },
                ]
              : [
                  {
                    label:
                      site.protocol === "https:"
                        ? labels.https
                        : site.protocol === "http:" ? labels.http : labels.unencrypted,
                    disabled: true,
                  },
                  ...(site.protocol === "https:"
                    ? [{ label: labels.certificates, disabled: true }]
                    : []),
                  ...permissions.map((p, i) => ({
                    label: p,
                    divider: i === 0,
                    choices: native.choices.map((choice) => ({
                      label: choice,
                      checked:
                        choice === (sessionStorage.getItem(key(p)) ?? native.choices[0]),
                      run: () => sessionStorage.setItem(key(p), choice),
                    })),
                  })),
                  {
                    label: labels.clearData,
                    divider: true,
                    keep: true,
                    run: () => setConfirmClear(true),
                  },
                ]
          }
        />
      )}
    </>
  );
}
