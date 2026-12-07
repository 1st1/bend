import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Button} from '@ui-sdk/react/button';
import {ArrowUpRight,MousePointer2,Play,RotateCcw} from 'lucide-react';
import Bend,{type WorkspaceControls} from '../bend/Bend';
import {journal,atlas,film} from '../bend/catalog';
import {usePlayback} from '../showcase/playback';
import './cinema.css';

const shots=[
  ['Approach','A field note, before the split.'],
  ['Across','The map opens beside the field note.'],
  ['Below','A film takes the lower half of the map.'],
  ['Wide','Three views of the same ridgeline.'],
] as const;
export default function Cinema(){
  return <Bend glassTools={false}>{(window,controls)=><Studio controls={controls}>{window}</Studio>}</Bend>;
}
function Studio({children,controls}:{children:ReactNode;controls:WorkspaceControls}){
  const stage=useRef<HTMLDivElement>(null), rig=useRef<HTMLDivElement>(null), current=useRef(controls);
  current.current=controls;
  const [shot,setShot]=useState(0),[playing,setPlaying]=useState(false), playback=usePlayback();
  const cursor=useRef<HTMLDivElement>(null);
  const camera=useRef({target:{x:0,y:0,z:1},x:0,y:0,z:1,frame:0,last:0});
  function aim(x:number,y:number,zoom:number){
    const c=camera.current;
    c.target={x,y,z:zoom};
    if(c.frame)return;
    const {offsetWidth:w,offsetHeight:h}=rig.current!;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    c.last=performance.now();
    function paint(now:number){
      const {target:t}=c, reduced=motion.matches;
      const settled=reduced || Math.max(Math.abs(t.x-c.x),Math.abs(t.y-c.y),Math.abs(t.z-c.z))<.00015;
      // One update per display frame, regardless of mouse polling rate. Use
      // elapsed time so the same move tracks alike on 60 Hz and 120 Hz screens.
      const k=settled?1:-Math.expm1(-Math.max(0,Math.min(now-c.last,64))/100);
      c.last=now;c.x+=(t.x-c.x)*k;c.y+=(t.y-c.y)*k;c.z+=(t.z-c.z)*k;
      rig.current!.style.transform=reduced?'none':`translate3d(${-165*c.x}px,${-82*c.y}px,0) rotateX(${6-22*c.y}deg) rotateY(${-5-32*c.x}deg) scale(${c.z})`;
      cursor.current!.style.transform=`translate3d(${c.x*w}px,${c.y*h}px,${reduced?0:28}px)`;
      c.frame=settled?0:requestAnimationFrame(paint);
    }
    c.frame=requestAnimationFrame(paint);
  }
  useLayoutEffect(()=>()=>{cancelAnimationFrame(camera.current.frame);camera.current.frame=0},[]);
  // Read layout coordinates, not the projected bounding box: otherwise moving
  // the camera would change its own target. Each leaf is positioned in this rig.
  function track(fx:number,fy:number,zoom:number){
    const root=rig.current!,pane=root.querySelector<HTMLElement>('.pane.active')!;
    let x=pane.offsetWidth*fx,y=pane.offsetHeight*fy;
    for(let el:HTMLElement|null=pane;el && el!==root;el=el.offsetParent as HTMLElement|null){x+=el.offsetLeft;y+=el.offsetTop}
    aim(x/root.offsetWidth-.5,y/root.offsetHeight-.5,zoom);
  }
  function edit(index:number){
    if(index===0){current.current.tour('workspace');current.current.send({type:'navigate',url:journal.url})}
    if(index===1)current.current.send({type:'split',axis:'horizontal',url:atlas.url});
    if(index===2)current.current.send({type:'split',axis:'vertical',url:film.url});
    setShot(index);
  }
  useLayoutEffect(()=>{
    const el=stage.current!,root=rig.current!;
    const fit=()=>el.style.setProperty('--fit',String(Math.min(el.clientWidth*.84/root.offsetWidth,el.clientHeight*.78/root.offsetHeight,1.08)));
    fit();const ro=new ResizeObserver(fit);ro.observe(el);return ()=>ro.disconnect();
  },[]);
  useEffect(()=>{document.title='Split study — Bend';edit(0)},[]);
  function project(i:number){if(i===3)aim(0,0,.91);else track(i===0?.4:.52,i===2?.45:.3,i===0?1.03:1.24)}
  useLayoutEffect(()=>{project(shot)},[shot]);
  function play(){void playback(async clock=>{
    setPlaying(true);clock.signal.addEventListener('abort',()=>setPlaying(false),{once:true});
    edit(0);await clock.wait(240);project(0);
    for(const index of [1,2]){
      await clock.wait(clock.reduced?500:1200);track(index===1?.94:.52,index===1?.45:.92,1.29);
      await clock.wait(clock.reduced?180:850);edit(index);
      await clock.wait(260);project(index);
    }
    await clock.wait(clock.reduced?500:1500);edit(3);
  })}
  function cut(index:number){for(let i=0;i<=index;i++)edit(i)}
  return <main className="cinema">
    <header><a href="./#playground" aria-label="Back to Bend playground">Bend <span>/</span> Motion studies</a><a href="?app">Desktop <ArrowUpRight size={14}/></a></header>
    <section className="cinema-intro"><small>FIELD SERIES　/　NO. 01</small><h1>Split <i>study.</i></h1><p>One ridgeline, three perspectives.</p></section>
    <div className="cinema-stage" ref={stage} role="img" aria-label={shots[shot][1]}
      onPointerMove={e=>{if(playing||e.pointerType==='touch')return;const r=e.currentTarget.getBoundingClientRect();aim((e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5,1.06)}}
      onPointerLeave={()=>{if(!playing)project(shot)}}>
      <div className="cinema-scale"><div className="cinema-rig" ref={rig}>
        <div inert className="cinema-window">{children}</div>
        <div className="cinema-cursor" ref={cursor} aria-hidden="true"><MousePointer2/><span>CAM 01</span></div>
      </div></div>
      <span className="cinema-coordinate">FIG. 01　/　SPATIAL VIEW</span>
    </div>
    <footer><div className="cinema-transport"><Button onClick={play} aria-label={playing?'Restart sequence':'Play sequence'}>{playing?<RotateCcw size={17}/>:<Play size={17}/>} {playing?'Restart':'Play sequence'}</Button><small>{playing?'Esc or click to stop':'Move your pointer to orbit'}</small></div>
      <nav aria-label="Camera shots">{shots.map(([label],i)=><Button key={label} aria-current={i===shot?'step':undefined} onClick={()=>cut(i)}><small>0{i+1}</small>{label}</Button>)}</nav>
      <p role="status">{shots[shot][1]}</p>
    </footer>
  </main>;
}
