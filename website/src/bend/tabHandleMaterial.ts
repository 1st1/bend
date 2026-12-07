const axes=['Horizontal','Vertical'] as const;
export const knobs=[
  {key:'outerShadow',label:'Outer shadow',unit:'%',max:100,initial:34},
  {key:'shadowBlur',label:'Shadow blur',unit:'px',max:12,initial:1},
  {key:'verticalGlow',label:'Vertical inner glow',unit:'%',max:100,initial:13},
  {key:'innerDepth',label:'Inner glow depth',unit:'px',max:16,initial:6},
  {key:'horizontalInnerShadow',label:'Horizontal inner shadow',unit:'%',max:100,initial:14},
  {key:'innerShadowDepth',label:'Side shadow depth',unit:'px',max:24,initial:11},
  ...axes.flatMap(edge=>['Highlight','Shadow'].map(kind=>({key:edge.toLowerCase()+kind,label:`${edge} ${kind.toLowerCase()}`,unit:'%',max:100,initial:edge==='Horizontal'?(kind==='Highlight'?28:74):(kind==='Highlight'?76:25)}))),
  {key:'width',label:'Edge width',unit:'px',max:6,initial:1},
  {key:'softness',label:'Edge softness',unit:'px',max:12,initial:2},
  {key:'glow',label:'Outer glow',unit:'%',max:100,initial:0},
  {key:'glowRadius',label:'Glow radius',unit:'px',max:16,initial:4},
];
export const defaults=Object.fromEntries(knobs.map(k=>[k.key,k.initial]));
export function shadow(r:typeof defaults){
  return [...axes.flatMap(axis=>[-1,1].flatMap(sign=>['Highlight','Shadow'].map(kind=>{
    const offset=sign*r.width,c=kind==='Highlight'?'255 255 255':'0 0 0';
    return `inset ${axis==='Horizontal'?offset:0}px ${axis==='Vertical'?offset:0}px ${r.softness}px -${r.softness/2}px rgb(${c} / ${r[axis.toLowerCase()+kind]}%)`;
  }))),
    ...[-1,1].map(sign=>`inset 0 ${sign*r.innerDepth}px ${r.innerDepth}px -${r.innerDepth/2}px rgb(255 225 209 / ${r.verticalGlow}%)`),
    ...[-1,1].map(sign=>`inset ${sign*r.innerShadowDepth}px 0 ${r.innerShadowDepth}px -${r.innerShadowDepth/2}px rgb(0 0 0 / ${r.horizontalInnerShadow}%)`),
    ...[-0.5,0.5].map(x=>`${x}px 0 ${r.shadowBlur}px rgb(0 0 0 / ${r.outerShadow}%)`),
    `0 0 ${r.glowRadius}px rgb(255 255 255 / ${r.glow}%)`].join(',');
}
export const defaultHandleShadow=shadow(defaults);
