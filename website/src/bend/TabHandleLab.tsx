import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {Button} from '@ui-sdk/react/button';
import {Slider,SliderControl,SliderTrack,SliderIndicator,SliderThumb} from '@ui-sdk/react/slider';
import {revealRow} from '../macos/scrollList';

import {defaults,knobs,shadow} from './tabHandleMaterial';
const storage='bend.tab-handle.v2';
const oldPairs:Record<string,string[]>={
  horizontalHighlight:['leftHighlight','rightHighlight'],horizontalShadow:['leftShadow','rightShadow'],
  verticalHighlight:['topHighlight','bottomHighlight'],verticalShadow:['topShadow','bottomShadow'],
  verticalGlow:['topGlow','bottomGlow'],horizontalInnerShadow:['innerLeftShadow','innerRightShadow'],
};
function draft(){
  const r={...defaults};
  try{
    const data=JSON.parse(localStorage.getItem(storage)??localStorage.getItem('bend.tab-handle.v1')??'{}');
    for(const k of knobs){
      const pair=(oldPairs[k.key]??[]).map(key=>data[key]).filter(Number.isInteger);
      const v=data[k.key]??(pair.length?Math.round(pair.reduce((a,b)=>a+b)/pair.length):undefined);
      if(Number.isInteger(v))r[k.key]=Math.max(0,Math.min(k.max,v));
    }
  }catch{}return r;
}
export default function TabHandleLab({shell,title}:{shell:RefObject<HTMLDivElement|null>;title:string}){
  const [r,set]=useState(draft),[original,compare]=useState(false),[status,notify]=useState('');
  const fallback=useRef<HTMLTextAreaElement>(null);
  const json=JSON.stringify({material:'bend-tab-handle',version:2,...r},null,2);
  useLayoutEffect(()=>{
    const list=shell.current?.querySelector<HTMLElement>('.sidebar .tablist');
    if(!list)return;
    const reveal=()=>{const selected=list.querySelector('.tabrow.selected');if(selected)revealRow(list,selected)};
    reveal();const observer=new ResizeObserver(reveal);observer.observe(list);
    return ()=>observer.disconnect();
  },[shell,title]);
  useLayoutEffect(()=>{const el=shell.current;if(!el||original)return;el.style.setProperty('--tab-handle-shadow',shadow(r));el.setAttribute('data-handle-lab','');return ()=>{el.removeAttribute('data-handle-lab');el.style.removeProperty('--tab-handle-shadow')}},[shell,r,original]);
  useEffect(()=>{try{localStorage.setItem(storage,JSON.stringify(r))}catch{}},[r]);
  useEffect(()=>{if(status==='Select and copy below.')fallback.current?.select()},[status]);
  return <div className="glass-settings"><div className="handle-preview" aria-label="Selected tab handle preview">
    <small>Editing selected tab</small><div className="handle-swatch">{title}</div>
  </div><div className="glass-scroll">
    <p>Horizontal adjusts the left and right together. Vertical adjusts the top and bottom together.</p>
    <div className="glass-actions"><Button aria-pressed={original} onClick={()=>compare(!original)}>{original?'Show draft':'Show original'}</Button></div>
    {knobs.map(k=><Slider className="glass-knob" key={k.key} min={0} max={k.max} step={1} value={r[k.key]} onValueChange={v=>{set(prev=>({...prev,[k.key]:v}));compare(false);notify('')}}>
      <div>{k.label}<span>{r[k.key]}{k.unit}</span></div><SliderControl className="glass-slider"><SliderTrack><SliderIndicator/><SliderThumb aria-label={k.label}/></SliderTrack></SliderControl>
    </Slider>)}
  </div><div className="glass-actions"><Button onClick={async()=>{try{await navigator.clipboard.writeText(json);notify('Settings copied.')}catch{notify('Select and copy below.')}}}>Copy settings</Button><Button onClick={()=>{set({...defaults});compare(false);notify('Draft reset.')}}>Reset</Button></div>
    <small role="status">{status||'Draft kept in this browser.'}</small>{status==='Select and copy below.'&&<textarea ref={fallback} readOnly aria-label="Tab handle settings JSON" value={json}/>}
  </div>;
}
