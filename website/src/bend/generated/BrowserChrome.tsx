// Generated from BrowserView.body and BrowserPane.header. Run npm run swiftui:generate.
import type { ReactNode } from "react";
import { IconButton } from "../../macos/Controls";
import { PaneSymbol as Symbol, type PaneBindings } from "../paneBindings";

export function BrowserShell(s: {side: "left" | "right"; visible: boolean; sidebar: (visible:boolean)=>ReactNode; canvas: ReactNode; chat: ReactNode}) {
  return <>
    {s.side === "right" && s.chat}
    {s.side === "left" && s.sidebar(s.visible)}
    {s.canvas}
    {s.side === "right" && s.sidebar(s.visible)}
    {s.side === "left" && s.chat}
  </>;
}

export function PaneTools(p: PaneBindings) {
  return <div className="pane-tools">
    {(p.focused || p.hovered) && <><IconButton name={"Back · ⌘["} disabled={!p.back} onClick={() => { p.act("focus"); p.act("back"); }}><Symbol name={"chevron.left"} /></IconButton>
    <IconButton name={"Forward · ⌘]"} disabled={p.start || !p.forward} onClick={() => { p.act("focus"); p.act("forward"); }}><Symbol name={"chevron.right"} /></IconButton>
    <IconButton name={p.loading ? "Stop loading" : "Reload · ⌘R"} disabled={p.start} onClick={() => { p.act("focus"); if (p.loading) { p.act("stop"); } else if (!p.start) { p.act("reload"); } }}><Symbol name={p.loading ? "xmark" : "arrow.clockwise"} /></IconButton>
    {p.permissions}{(p.pageCount > 1) && <><IconButton name={p.zoomed ? "Restore split layout · ⌘⇧↩" : "Maximize pane · ⌘⇧↩"} disabled={false} onClick={() => { p.act("zoom"); }}><Symbol name={p.zoomed ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right"} /></IconButton></>}</>}
    {(p.returnAddress) && <><IconButton name={p.pinned ? "Return to Pinned URL" : "Return to Favorite URL"} disabled={false} onClick={() => { p.act("returnPane"); }}><Symbol name={"arrow.uturn.backward"} /></IconButton></>}
    {(p.pinned || p.focused || p.hovered) && <>{p.pinClose}</>}
  </div>;
}
