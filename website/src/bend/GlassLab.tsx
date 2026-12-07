import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {Slider,SliderControl,SliderTrack,SliderIndicator,SliderThumb} from '@ui-sdk/react/slider';
import {Button} from '@ui-sdk/react/button';
import './glass-lab.css';
import {journal,signal} from './catalog';

// The keys are also the CSS variable suffixes and the portable recipe format.
const knobs = [
  ['strongBlur','Strong blur','px',0,60,24], ['strongOpacity','Strong blur opacity','%',0,100,100],
  ['lightBlur','Light blur','px',0,20,3], ['lightOpacity','Light blur opacity','%',0,100,100],
  ['strongCoverage','Strong blur area','%',0,100,68],
  ['saturation','Backdrop saturation','%',0,250,100], ['brightness','Backdrop brightness','%',0,200,100],
  ['tint','Dark tint','%',0,90,38],
  ['ridgeWidth','Top bevel depth','px',1,16,5], ['highlight','Top highlight','%',0,100,32],
  ['shade','Ridge shadow','%',0,100,24], ['glint','Bottom glint','%',0,100,14],
] as const;
type Recipe=Record<typeof knobs[number][0],number>;
const defaults=Object.fromEntries(knobs.map(([key,,,,,v])=>[key,v])) as Recipe;
const storage='bend.pane-titlebar-glass.v1';
function draft(){
  const value={...defaults};
  try{const saved=JSON.parse(localStorage.getItem(storage)??'null');
    for(const [key,,,min,max] of knobs)if(Number.isInteger(saved?.[key]))value[key]=Math.max(min,Math.min(max,saved[key]));
  }catch{/* Storage is optional. */}return value;
}
export default function GlassLab({shell,openSample,opaque}:{shell:RefObject<HTMLDivElement|null>;openSample:(url:string)=>void;opaque:boolean}){
  const [recipe,setRecipe]=useState(draft),[original,setOriginal]=useState(false),[status,setStatus]=useState('');
  const [solo,setSolo]=useState(false);
  const fallback=useRef<HTMLTextAreaElement>(null);
  const text=JSON.stringify({material:'bend-pane-titlebar',version:1,...recipe},null,2);
  useLayoutEffect(()=>{
    const el=shell.current;if(!el)return;
    for(const [key,,unit] of knobs)el.style.setProperty(`--glass-${key}`,recipe[key]+unit);
    if(solo)el.style.setProperty('--glass-strongCoverage','0%');
    el.toggleAttribute('data-glass-lab',!original);
    return ()=>{el.removeAttribute('data-glass-lab');for(const [key] of knobs)el.style.removeProperty(`--glass-${key}`)};
  },[recipe,original,shell,solo]);
  useEffect(()=>{try{localStorage.setItem(storage,JSON.stringify(recipe))}catch{}},[recipe]);
  useEffect(()=>{if(status==='Select and copy below.')fallback.current?.select()},[status]);
  return <div className="glass-settings">
    <div className="glass-scroll">
    <p>Scroll a page under its titlebar. Strong blur covers the top; light blur reveals detail at the bottom. Saturation and brightness affect the page underneath, before tint and highlights.</p>
    <div className="glass-actions"><Button onClick={()=>openSample(journal.url)}>Open field notes</Button>
      <Button onClick={()=>openSample(signal.url)}>Open Night Signal</Button></div>
    <div className="glass-actions">
      <Button aria-pressed={original} onClick={()=>setOriginal(!original)}>{original?'Show draft':'Show original'}</Button>
      <Button aria-pressed={solo&&!original} onClick={()=>{
        const enable=!solo||original;setSolo(enable);setOriginal(false);
        if(enable){
          const body=shell.current?.querySelector<HTMLElement>('.pane.active .page-body');
          const headline=body?.querySelector('.night-signal h1');
          if(body&&headline&&body.scrollTop===0)body.scrollTop=headline.getBoundingClientRect().top-body.getBoundingClientRect().top;
        }
      }}>Solo light blur</Button></div>
    {solo&&!original && <p>Previewing light blur across the whole titlebar. Scroll text behind it and move Light blur. Set Light blur opacity above 0%. Your saved band sizes stay unchanged.</p>}
    {opaque && <p>Turn off Opaque chrome to preview glass.</p>}
    <p className="glass-reduced">Reduce Transparency is on; the titlebar stays opaque.</p>
    {knobs.map(([key,label,unit,min,max])=><Slider className="glass-knob" key={key} min={min} max={max} step={1} value={recipe[key]}
      onValueChange={v=>{setRecipe(r=>({...r,[key]:v}));setOriginal(false);setStatus('')}}>
      <div>{label}<span>{recipe[key]}{unit}</span></div>
      <SliderControl className="glass-slider"><SliderTrack><SliderIndicator/><SliderThumb aria-label={label}/></SliderTrack></SliderControl>
      {key==='strongCoverage' && <small>Height of the strongly blurred band, measured from the top.</small>}
      {key==='ridgeWidth' && <small>Height of the bright lip. Its shadow fades over the same distance below.</small>}
    </Slider>)}
    </div>
    <div className="glass-actions"><Button onClick={async()=>{try{await navigator.clipboard.writeText(text);setStatus('Settings copied.')}catch{setStatus('Select and copy below.')}}}>Copy settings</Button>
      <Button onClick={()=>{setRecipe({...defaults});setOriginal(false);setSolo(false);setStatus('Draft reset.')}}>Reset</Button></div>
    <small role="status">{status||'Draft kept in this browser.'}</small>
    {status==='Select and copy below.' && <textarea ref={fallback} readOnly aria-label="Glass settings JSON" value={text}/>}
  </div>;
}
