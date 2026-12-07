// Project the two nested row buttons, not the AppKit drag surface or materials.
import assert from 'node:assert/strict';
const only=xs=>{assert.equal(xs.length,1);return xs[0]};
const args=n=>(n.args?.args??[]).map(a=>a.expr);
const tag=n=>n.fn?.field??n.fn?.name;
const path=n=>n.base?`${path(n.base)}.${n.field}`:n.name;
const base=n=>n.fn?.base?base(n.fn.base):n;
const children=n=>args(base(n)).at(-1).body.elements;
function mod(n,key){for(;n?.fn;n=n.fn.base)if(tag(n)===key)return n;throw Error(`Missing .${key}`);}
const refs={pinned:'p.pinned',tab:'p.tab','option.pressed':'p.option','OptionKeyState.optionAtClick':'event.altKey',label:'label',
  selected:'p.selected',hovered:'hovered',isDragPreview:'p.preview','tab.isPinned':'p.pinned','tab.pages.count':'p.count','store.sidebarWidth':'p.width','tab.title':'p.title'};
function expr(n){
  if(n._kind==='string_literal_expr')return JSON.stringify(n.value);
  if(['integer_literal_expr','boolean_literal_expr'].includes(n._kind))return String(n.value);
  if(n._kind==='paren_expr')return expr(n.sub_expr);
  if(n._kind==='sequence_expr')return '('+n.elements.map(x=>x._kind==='ternary_expr'?`? ${expr(x.then_expr)} :`:['>','>=','&&','||'].includes(x.name)?x.name:expr(x)).join(' ')+')';
  if(n._kind==='interpolated_string_literal_expr'){
    const parts=n.appending_expr.body.elements.filter(x=>x._kind!=='var_decl').map(x=>{
      assert(['appendLiteral(_:)','appendInterpolation'].includes(tag(x)));return expr(only(args(x)));
    });return `[${parts.join(', ')}].join("")`;
  }
  const ref=refs[path(n)];assert(ref,`Unsupported row expression ${path(n)??n._kind}`);return ref;
}
function statement(n){
  if(n._kind==='if_stmt')return `if (${expr(only(n.conditions))}) { ${n.then_stmt.elements.map(statement).join(' ')} }`+(n.else_stmt?' else '+statement(n.else_stmt):'');
  if(n._kind==='brace_stmt')return `{ ${n.elements.map(statement).join(' ')} }`;
  if(n._kind==='return_stmt')return `return ${expr(n.result)};`;
  const op=path(n.fn);
  if(op==='setPinned')return `p.setPinned(${expr(only(args(n)))});`;
  if(op==='close'){assert(!args(n).length);return 'p.close();';}
  const fn={'store.toggleTabPinned':'togglePin','store.select':'select'}[op];assert(fn && path(only(args(n)))==='tab.id',`Unsupported row action ${op}`);return `p.${fn}();`;
}
export function compileRows(rowBody,pinBody){
  const row=only(rowBody.filter(n=>n._kind==='return_stmt')).result;
  const pin=only(pinBody('button')),button=base(pin);assert.equal(tag(button),'Button');
  const label=pinBody('label').map(statement).join('\n    ');
  const image=base(only(children(button)));assert.equal(tag(image),'Image');
  function rowItem(n){
    if(n._kind==='if_stmt'){assert(!n.else_stmt);return `{${expr(only(n.conditions))} && <>${n.then_stmt.elements.map(rowItem).join('')}</>}`;}
    const el=base(n);
    switch(tag(el)){
      case 'Button':{
        const stack=base(only(children(el)));assert.equal(tag(stack),'HStack');
        const description=expr(only(args(mod(n,'accessibilityValue'))));
        return `<button tabIndex={0} className="tab-select" style={{gap:${expr(args(stack)[0])}}} aria-current={p.selected ? "page" : undefined} aria-description={${description} || undefined} onClick={event=>{ ${args(el)[0].body.elements.map(statement).join(' ')} }}>\n      ${children(stack).map(rowItem).join('\n      ')}\n    </button>`;
      }
      case 'SidebarTabIcon':return '{p.icon}';
      case 'FadingTabTitle':return `<span className="tab-title">{${expr(only(args(el)))}}</span>`;
      case 'Text':return `<small>{${expr(only(args(el)))}}</small>`;
      case 'PinCloseButton':return '{p.pinClose}';
      default:throw Error(`Unsupported sidebar row child ${tag(el)}`);
    }
  }
  assert.equal(tag(base(row)),'HStack');
  const [edge,inset]=args(mod(row,'padding'));assert.equal(edge.name,'horizontal');
  return `// Generated from SidebarTabRow.body and PinCloseButton. Run npm run swiftui:generate.
import {useState,type CSSProperties,type ReactNode} from "react";

export function PinClose(p:{tab:boolean; pinned:boolean; option:boolean; setPinned:(value:boolean)=>void; close:()=>void; glyph:(symbol:"pin.fill"|"pin"|"xmark")=>ReactNode}) {
  const label=(()=>{
    ${label}
  })();
  return <button tabIndex={0} data-pinned={p.pinned || undefined} className={p.tab ? "tab-close" : "chrome-button pane-pin-close"} aria-label={${expr(only(args(mod(pin,'accessibilityLabel'))))}} title={${expr(only(args(mod(pin,'help'))))}} onClick={event=>{ ${args(button)[0].body.elements.map(statement).join(' ')} }}>
    {p.glyph(${expr(only(args(image)))})}
  </button>;
}

export function SidebarRow(p:{id:string; selected:boolean; pinned:boolean; preview?:boolean; width:number; count:number; title:string; icon:ReactNode; pinClose:ReactNode; select:()=>void; togglePin:()=>void; onPreview?:(el:HTMLElement|null)=>void}) {
  const [over,setOver]=useState(false),[focus,setFocus]=useState(false);
  const hovered=over || focus;
  return <div className={"tabrow"+(p.selected?" selected":"")+(p.pinned?" pinned":"")} data-tab-id={p.id}
    style={{"--row-inset":"${expr(inset)}px","--row-gap":"${expr(args(base(row))[0])}px"} as CSSProperties}
    onMouseEnter={e=>{setOver(true);p.onPreview?.(e.currentTarget)}} onMouseLeave={()=>{setOver(false);p.onPreview?.(null)}}
    onFocusCapture={()=>setFocus(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false)}}>
    ${children(row).map(rowItem).join('\n    ')}
  </div>;
}
`;
}
