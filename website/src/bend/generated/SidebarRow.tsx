// Generated from SidebarTabRow.body and PinCloseButton. Run npm run swiftui:generate.
import {useState,type CSSProperties,type ReactNode} from "react";

export function PinClose(p:{tab:boolean; pinned:boolean; option:boolean; setPinned:(value:boolean)=>void; close:()=>void; glyph:(symbol:"pin.fill"|"pin"|"xmark")=>ReactNode}) {
  const label=(()=>{
    if (p.pinned) { return (p.tab ? "Unpin tab" : "Unpin pane"); }
    if (p.option) { return (p.tab ? "Pin tab" : "Pin pane"); }
    return (p.tab ? "Close tab" : "Close pane");
  })();
  return <button tabIndex={0} data-pinned={p.pinned || undefined} className={p.tab ? "tab-close" : "chrome-button pane-pin-close"} aria-label={label} title={(p.pinned || p.option ? label : ["", label, " · ", (p.tab ? "⌘⇧W" : "⌘W"), " · Option-click to pin"].join(""))} onClick={event=>{ if (p.pinned) { p.setPinned(false); } else if (event.altKey) { p.setPinned(true); } else { p.close(); } }}>
    {p.glyph((p.pinned ? "pin.fill" : (p.option ? "pin" : "xmark")))}
  </button>;
}

export function SidebarRow(p:{id:string; selected:boolean; pinned:boolean; preview?:boolean; width:number; count:number; title:string; icon:ReactNode; pinClose:ReactNode; select:()=>void; togglePin:()=>void; onPreview?:(el:HTMLElement|null)=>void}) {
  const [over,setOver]=useState(false),[focus,setFocus]=useState(false);
  const hovered=over || focus;
  return <div className={"tabrow"+(p.selected?" selected":"")+(p.pinned?" pinned":"")} data-tab-id={p.id}
    style={{"--row-inset":"11px","--row-gap":"8px"} as CSSProperties}
    onMouseEnter={e=>{setOver(true);p.onPreview?.(e.currentTarget)}} onMouseLeave={()=>{setOver(false);p.onPreview?.(null)}}
    onFocusCapture={()=>setFocus(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false)}}>
    <button tabIndex={0} className="tab-select" style={{gap:9}} aria-current={p.selected ? "page" : undefined} aria-description={(p.count > 1 ? ["", p.count, " panes"].join("") : "") || undefined} onClick={event=>{ if (event.altKey) { p.togglePin(); } else { p.select(); } }}>
      {p.icon}
      <span className="tab-title">{p.title}</span>
      {(p.count > 1 && p.width >= 160) && <><small>{["", p.count, ""].join("")}</small></>}
    </button>
    {(p.selected || hovered || p.pinned || p.preview) && <>{p.pinClose}</>}
  </div>;
}
