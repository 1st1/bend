import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {Button} from '@ui-sdk/react/button';
import {Slider,SliderControl,SliderTrack,SliderIndicator,SliderThumb} from '@ui-sdk/react/slider';
import {revealRow} from '../macos/scrollList';

const edges=['Top','Right','Bottom','Left'] as const;
const knobs=[
  {key:'outerShadow',label:'Outer shadow',unit:'%',max:100,initial:55},
  {key:'shadowBlur',label:'Shadow blur',unit:'px',max:12,initial:0},
  {key:'topGlow',label:'Inner top glow',unit:'%',max:100,initial:12},
  {key:'bottomGlow',label:'Inner bottom glow',unit:'%',max:100,initial:10},
  {key:'innerDepth',label:'Inner glow depth',unit:'px',max:16,initial:5},
  {key:'innerLeftShadow',label:'Inner left shadow',unit:'%',max:100,initial:0},
  {key:'innerRightShadow',label:'Inner right shadow',unit:'%',max:100,initial:0},
  {key:'innerShadowDepth',label:'Side shadow depth',unit:'px',max:24,initial:5},
  ...edges.flatMap(edge=>['Highlight','Shadow'].map(kind=>({key:edge.toLowerCase()+kind,label:`${edge} ${kind.toLowerCase()}`,unit:'%',max:100,initial:kind==='Highlight'?(edge==='Top'?38:edge==='Bottom'?34:0):0}))),
  {key:'width',label:'Edge width',unit:'px',max:6,initial:1},
  {key:'softness',label:'Edge softness',unit:'px',max:12,initial:1},
  {key:'glow',label:'Outer glow',unit:'%',max:100,initial:0},
  {key:'glowRadius',label:'Glow radius',unit:'px',max:16,initial:4},
];
const defaults=Object.fromEntries(knobs.map(k=>[k.key,k.initial]));
const storage='bend.tab-handle.v1';
function draft(){const r={...defaults};try{const data=JSON.parse(localStorage.getItem(storage)??'null');for(const k of knobs)if(Number.isInteger(data?.[k.key]))r[k.key]=Math.max(0,Math.min(k.max,data[k.key]));}catch{}return r}
function shadow(r:typeof defaults){
  const offsets=[[0,1],[-1,0],[0,-1],[1,0]];
  return [...edges.flatMap((e,i)=>['Highlight','Shadow'].map(kind=>{
    const [x,y]=offsets[i],c=kind==='Highlight'?'255 255 255':'0 0 0';
    return `inset ${x*r.width}px ${y*r.width}px ${r.softness}px -${r.softness/2}px rgb(${c} / ${r[e.toLowerCase()+kind]}%)`;
  })),
    ...[r.topGlow,r.bottomGlow].map((strength,i)=>`inset 0 ${(i?-1:1)*r.innerDepth}px ${r.innerDepth}px -${r.innerDepth/2}px rgb(255 225 209 / ${strength}%)`),
    ...[r.innerLeftShadow,r.innerRightShadow].map((strength,i)=>`inset ${(i?-1:1)*r.innerShadowDepth}px 0 ${r.innerShadowDepth}px -${r.innerShadowDepth/2}px rgb(0 0 0 / ${strength}%)`),
    ...[-0.5,0.5].map(x=>`${x}px 0 ${r.shadowBlur}px rgb(0 0 0 / ${r.outerShadow}%)`),
    `0 0 ${r.glowRadius}px rgb(255 255 255 / ${r.glow}%)`].join(',');
}
export default function TabHandleLab({shell,title}:{shell:RefObject<HTMLDivElement|null>;title:string}){
  const [r,set]=useState(draft),[original,compare]=useState(false),[status,notify]=useState('');
  const fallback=useRef<HTMLTextAreaElement>(null);
  const json=JSON.stringify({material:'bend-tab-handle',version:1,...r},null,2);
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
    <p>Outer shadow darkens the silhouette at the sides. The warm top and bottom glows fade inward, independently of the narrow edge highlights.</p>
    <div className="glass-actions"><Button aria-pressed={original} onClick={()=>compare(!original)}>{original?'Show draft':'Show original'}</Button></div>
    {knobs.map(k=><Slider className="glass-knob" key={k.key} min={0} max={k.max} step={1} value={r[k.key]} onValueChange={v=>{set(prev=>({...prev,[k.key]:v}));compare(false);notify('')}}>
      <div>{k.label}<span>{r[k.key]}{k.unit}</span></div><SliderControl className="glass-slider"><SliderTrack><SliderIndicator/><SliderThumb aria-label={k.label}/></SliderTrack></SliderControl>
    </Slider>)}
  </div><div className="glass-actions"><Button onClick={async()=>{try{await navigator.clipboard.writeText(json);notify('Settings copied.')}catch{notify('Select and copy below.')}}}>Copy settings</Button><Button onClick={()=>{set({...defaults});compare(false);notify('Draft reset.')}}>Reset</Button></div>
    <small role="status">{status||'Draft kept in this browser.'}</small>{status==='Select and copy below.'&&<textarea ref={fallback} readOnly aria-label="Tab handle settings JSON" value={json}/>}
  </div>;
}
