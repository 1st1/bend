import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import "./swiftui.css";

export const indices = (end:number,start=0) => Array.from({length:end-start},(_,i)=>start+i);
export const white = (alpha:number) => `rgb(255 255 255 / ${alpha})`;

const media = () => matchMedia("(prefers-reduced-motion: reduce)");
function subscribe(notify:()=>void) {
  const query=media();
  query.addEventListener("change",notify);
  return ()=>query.removeEventListener("change",notify);
}
export const useReducedMotion = () => useSyncExternalStore(subscribe,()=>media().matches,()=>true);

export function GeometryReader({children}:{children:(g:{size:{width:number;height:number}})=>ReactNode}) {
  const ref=useRef<HTMLDivElement>(null);
  const [size,setSize]=useState({width:0,height:0});
  useLayoutEffect(()=>{
    const el=ref.current!;
    setSize({width:el.clientWidth,height:el.clientHeight});
    const observer=new ResizeObserver(([{contentRect:{width,height}}])=>
      setSize(old=>old.width===width && old.height===height ? old : {width,height}));
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  return <div ref={ref} className="swift-geometry">{children({size})}</div>;
}

// Approximate a SwiftUI animation transaction with keyed DOM positions. Capture
// only views marked by .transition or .geometryGroup; exiting copies are inert.
export function useSwiftAnimation() {
  const root=useRef<HTMLElement>(null);
  function animate(seconds:number|null, change:()=>void) {
    const host=root.current;
    if(!host || !seconds || media().matches) {change();return;}
    const targets=()=>Array.from(host.querySelectorAll<HTMLElement>("[data-swift-move], [data-swift-offset]"));
    host.querySelectorAll("[data-swift-exit]").forEach(el=>el.remove());
    const before=new Map(targets().map(el=>{
      const box=el.getBoundingClientRect(), css=getComputedStyle(el);
      return [el,{box,font:css.font,color:css.color}] as const;
    }));
    host.style.setProperty("--swift-duration",`${seconds}s`);
    flushSync(change);
    const timing={duration:seconds*1000,easing:"ease-in-out"};
    for(const el of targets()) {
      const old=before.get(el), box=el.getBoundingClientRect();
      el.getAnimations().forEach(a=>a.cancel());
      if(old) {
        before.delete(el);
        el.animate([{translate:`${old.box.x-box.x}px ${old.box.y-box.y}px`},{translate:"0 0"}],timing);
      } else if(el.dataset.swiftOffset!==undefined) {
        el.animate([{opacity:0,translate:`0 ${el.dataset.swiftOffset}px`},{opacity:1,translate:"0 0"}],timing);
      }
    }
    const origin=host.getBoundingClientRect();
    for(const [el,{box,font,color}] of before) if(el.dataset.swiftOffset!==undefined) {
      const copy=el.cloneNode(true) as HTMLElement;
      copy.removeAttribute("data-swift-offset");
      copy.dataset.swiftExit="";
      copy.inert=true;
      copy.setAttribute("aria-hidden","true");
      Object.assign(copy.style,{position:"absolute",pointerEvents:"none",font,color,
        left:`${box.left-origin.left}px`,top:`${box.top-origin.top}px`,width:`${box.width}px`});
      host.append(copy);
      copy.animate([{opacity:1},{opacity:0,translate:`0 ${el.dataset.swiftOffset}px`}],timing)
        .finished.then(()=>copy.remove(),()=>copy.remove());
    }
  }
  return {root,animate};
}
