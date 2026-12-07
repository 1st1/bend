// Compile a named SwiftUI body from swiftc's *parse* tree. The only application
// bindings are the selected view, its exported data, and its native color token.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const source=new URL('../../Sources/Browse/BrowserView.swift',import.meta.url);
const output=new URL('../src/bend/generated/StartPage.tsx',import.meta.url);
const name=n=>n.name?.base_name?.name;
const only=a=>{assert.equal(a.length,1);return a[0]};
const one=(nodes,key)=>only(nodes.filter(n=>name(n)===key));
const args=n=>n.args?.args??[];
function signature(n,...labels){assert.deepEqual(args(n).map(a=>a.label??''),labels,`Unsupported ${n.fn?.field??n.fn?.name} arguments`);return args(n).map(a=>a.expr);}
const call=(n,key)=>n?._kind==='call_expr' && (n.fn.name??n.fn.field)===key;
const symbol=(n,key)=>n?._kind==='unresolved_member_expr' && n.name===key;
const quote=JSON.stringify;
const indent=s=>s.split('\n').map(line=>line?'  '+line:line).join('\n');
const ident=s=>{assert(/^[A-Za-z_][A-Za-z_0-9]*$/.test(s),`Unsupported identifier ${s}`);return s};
const setter=s=>`set${s[0].toUpperCase()}${s.slice(1)}`;
const bindings=nodes=>nodes.flatMap(n=>n.pattern_entries??[]);
const bound=p=>name(p.pattern.sub_pattern??p.pattern);

export function compileStartPage(path=fileURLToPath(source)) {
  const file=fs.readFileSync(path), ast=JSON.parse(execFileSync('swiftc',['-frontend','-dump-parse','-dump-ast-format','json',path],{maxBuffer:32*1024*1024}));
  const members=one(ast.items,'StartPage').members, chrome=one(ast.items,'Chrome').members;
  const states=new Set(), scope=new Set(), hooks=[];
  function fail(n){throw Error(`Unsupported SwiftUI in StartPage: ${n?.fn?.field??n?.fn?.name??n?.field??n?.name??n?._kind}`);}
  function value(n) {
    switch(n._kind){
      case 'integer_literal_expr':case 'float_literal_expr':return (n.negative?'-':'')+n.value;
      case 'boolean_literal_expr':return n.value;
      case 'string_literal_expr':return quote(n.value);
      case 'nil_literal_expr':return 'null';
      case 'unresolved_decl_ref_expr':if(scope.has(n.name))return ident(n.name);break;
      case 'paren_expr':return `(${value(n.sub_expr)})`;
      case 'subscript_expr':return `${value(n.base)}[${value(only(signature(n,'')))}]`;
      case 'unresolved_dot_expr':
        if(n.base.name==='Self' && n.field==='shortcutGroups')return 'shortcutGroups';
        if(n.base.name==='Chrome' && n.field==='muted')return value(only(bindings(chrome).filter(p=>bound(p)==='muted')).original_init);
        if(n.field==='indices')return `indices(${value(n.base)}.length)`;
        if(n.field==='count')return `${value(n.base)}.length`;
        if(['size','height','width'].includes(n.field))return `${value(n.base)}.${n.field}`;
        if(/^\d+$/.test(n.field))return `${value(n.base)}[${n.field}]`;
        break;
      case 'sequence_expr':{
        const [a,op,b]=n.elements; assert.equal(n.elements.length,3);
        if(op._kind==='ternary_expr')return `(${value(a)} ? ${value(op.then_expr)} : ${value(b)})`;
        if(op.name==='..<')return `indices(${value(b)}, ${value(a)})`;
        break;
      }
      case 'unresolved_member_expr':if(n.name==='identity')return 'null';break;
      case 'call_expr':{
        if(call(n,'opacity') && (symbol(n.fn.base,'white') || (n.fn.base?.base?.name==='Color' && n.fn.base.field==='white')))
          return `white(${value(only(signature(n,'')))})`;
        if(call(n,'smooth'))return value(only(signature(n,'duration')));
        if(call(n,'degrees'))return value(only(signature(n,'')));
        if(call(n,'combined') && symbol(n.fn.base,'opacity')) {
          const offset=only(signature(n,'with'));assert(call(offset,'offset'));return value(only(signature(offset,'y')));
        }
      }
    }
    return fail(n);
  }
  for(const p of bindings(members)) {
    const key=bound(p); if(key==='body')continue;
    if(key==='shortcutGroups'){assert(one(members,key).static);continue;}
    const attr=only(one(members,key).attrs.filter(a=>a._kind==='custom_attr'));
    const wrapper=file.subarray(attr.range.start,attr.range.start+100).toString().match(/^@(\w+)/)?.[1];
    if(wrapper==='Environment') {
      assert.equal(only(args(attr)).expr.parsed_path.field,'accessibilityReduceMotion');
      hooks.push(`const ${ident(key)} = useReducedMotion();`);
    } else {
      assert(['ViewState','State'].includes(wrapper));assert.equal(p.original_init._kind,'boolean_literal_expr');
      hooks.push(`const [${ident(key)}, ${setter(key)}] = useState(${value(p.original_init)});`);states.add(key);
    }
    scope.add(key);
  }
  // Elements keep their styles until a layout modifier needs a wrapping box.
  const el=(tag,children=[],cls)=>({tag,children,attrs:cls?{className:quote(cls)}:{},style:{}});
  function render(v) {
    if(typeof v==='string')return v;
    const attr=Object.entries(v.attrs).map(([k,x])=>` ${k}={${x}}`).join('');
    const css=Object.entries(v.style).map(([k,x])=>`${k}: ${x}`).join(', ');
    const start=`<${v.tag}${attr}${css?` style={{${css}}}`:''}`;
    if(!v.children.length)return start+' />';
    return `${start}>\n${indent(v.children.map(render).join('\n'))}\n</${v.tag}>`;
  }
  function closure(n,fn) {
    assert.equal(n._kind,'closure_expr');const params=(n.params.params??[]).map(name);
    const saved=new Set(scope);params.forEach(p=>scope.add(p));
    try {return fn(n.body.elements,params);} finally {scope.clear();saved.forEach(p=>scope.add(p));}
  }
  function content(n) {return closure(n,(nodes,params)=>{assert(!params.length);return nodes.map(view);});}
  function action(n) {
    return closure(n,(nodes,params)=>{
      assert(!params.length);const stmt=only(nodes);
      if(call(stmt,'withAnimation')){const [animation,body]=signature(stmt,'','');return `animate(${value(animation)}, () => ${action(body)})`;}
      if(call(stmt,'toggle') && states.has(stmt.fn.base.name)){signature(stmt);return `${setter(stmt.fn.base.name)}(was => !was)`;}
      return fail(stmt);
    });
  }
  function view(n) {
    if(n._kind!=='call_expr')return fail(n);
    const fn=n.fn, key=fn.name??fn.field;
    if(fn._kind==='unresolved_decl_ref_expr') {
      switch(key){
        case 'GeometryReader':return closure(only(signature(n,'')),(nodes,p)=>{
          const v=el('GeometryReader',[`{(${ident(only(p))}) => (\n${indent(render(view(only(nodes))))}\n)}`]); return v;
        });
        case 'ScrollView':return el('div',content(only(signature(n,''))),'swift-scroll');
        case 'VStack': case 'HStack': case 'ZStack':{
          const options=args(n).slice(0,-1);const children=content(args(n).at(-1).expr);
          const v=el(key==='VStack'?'div':'span',children,`swift-${key.toLowerCase()}`);
          for(const {label,expr} of options){
            if(label==='spacing')v.style.gap=value(expr);
            else if(label==='alignment' && symbol(expr,'firstTextBaseline'))v.style.alignItems='"baseline"';
            else fail(expr);
          }return v;
        }
        case 'Text':{
          const text=value(only(signature(n,'')));return {...el('span',[`{${text}}`]),text};
        }
        case 'Spacer':{const v=el('span',[],'swift-spacer');v.style.minWidth=value(only(signature(n,'minLength')));return v;}
        case 'Image':{const [s]=signature(n,'systemName');assert.equal(s.value,'chevron.down','Unsupported SF Symbol');const v=el('ChevronDown');v.attrs['aria-hidden']='true';v.attrs.size='"1em"';return v;}
        case 'ForEach':{
          const [seq,id,body]=signature(n,'','id','');assert.equal(id.parsed_path._kind,'dot_self_expr');
          return closure(body,(nodes,params)=>{
            const i=ident(only(params)), statements=[], children=[];
            for(const s of nodes){
              if(s._kind==='pattern_binding_decl'){const p=only(s.pattern_entries),k=ident(bound(p));statements.push(`const ${k} = ${value(p.original_init)};`);scope.add(k);}
              else if(s._kind==='var_decl'){assert(s.let);}
              else children.push(render(view(s)));
            }
            const fragment=`<Fragment key={${i}}>\n${indent(children.join('\n'))}\n</Fragment>`;
            return `{${value(seq)}.map((${i}) => {\n${indent([...statements,`return (${fragment});`].join('\n'))}\n})}`;
          });
        }
        case 'Button':{const [perform,label]=signature(n,'','label');const v=el('button',content(label),'swift-button');v.attrs.type='"button"';v.attrs.onClick=`() => ${action(perform)}`;return v;}
        default:return fail(n);
      }
    }
    assert.equal(fn._kind,'unresolved_dot_expr');let v=view(fn.base);assert.equal(typeof v,'object',`Unsupported modifier on ${fn.base.fn?.name}`);
    switch(key){
      case 'opacity':v.style.opacity=value(only(signature(n,'')));break;
      case 'rotationEffect':v.style.transform='`rotate(${'+value(only(signature(n,'')))+'}deg)`';break;
      case 'monospaced':signature(n);v.style.fontFamily='"ui-monospace, monospace"';break;
      case 'fixedSize':signature(n);v.style.whiteSpace='"nowrap"';v.style.flexShrink='0';break;
      case 'font':{
        const f=only(signature(n,''));assert(call(f,'system'));
        for(const a of args(f)){if(a.label==='size')v.style.fontSize=value(a.expr);else if(a.label==='weight'&&symbol(a.expr,'medium'))v.style.fontWeight='500';else fail(a.expr);}break;
      }
      case 'foregroundStyle':v.style.color=value(only(signature(n,'')));break;
      case 'frame':{
        v=el('div',[v],'swift-frame');
        for(const a of args(n)){assert(['maxWidth','minHeight'].includes(a.label));v.style[a.label]=symbol(a.expr,'infinity')?'"100%"':value(a.expr);}break;
      }
      case 'padding':{
        const a=args(n);assert(a.every(p=>!p.label));if(a.length===1){v=el('div',[v],'swift-padding');v.style.padding=value(a[0].expr);}
        else {assert.equal(a.length,2);assert(['horizontal','vertical'].includes(a[0].expr.name));v.style[a[0].expr.name==='horizontal'?'paddingInline':'paddingBlock']=value(a[1].expr);}break;
      }
      case 'background':{const [color,shape]=signature(n,'','in');assert(call(shape,'Capsule'));signature(shape);v.style.background=value(color);v.style.borderRadius='"9999px"';break;}
      case 'contentShape':{const [shape]=signature(n,'');assert(['Rectangle','Capsule'].includes(shape.fn.name));signature(shape);break;} // DOM hit testing uses the enclosing control.
      case 'buttonStyle':assert(symbol(only(signature(n,'')),'plain'));break;
      case 'geometryGroup':signature(n);v.attrs['data-swift-move']='""';break;
      case 'onHover':closure(only(signature(n,'')),(nodes,p)=>{
        const seq=only(nodes);assert.equal(seq._kind,'sequence_expr');const [s,op,val]=seq.elements;
        assert.equal(only(p),'$0');assert(states.has(s.name)&&op._kind==='assign_expr'&&val.decl.includes('.$0@'));
        v.attrs.onMouseEnter=`() => ${setter(s.name)}(true)`;v.attrs.onMouseLeave=`() => ${setter(s.name)}(false)`;
      });break;
      case 'transition':v.attrs['data-swift-offset']=`${value(only(signature(n,'')))} ?? undefined`;break;
      case 'accessibilityElement':{
        const [mode]=signature(n,'children');assert(['ignore','combine'].includes(mode.name));v.attrs.role='"group"';
        if(mode.name==='combine'){
          const text=v.children.flatMap(child=>child.text?[child.text]:[]);
          assert(text.length && v.children.every(child=>child.text || child.attrs?.className==='"swift-spacer"'),'Unsupported combined children');
          v.attrs['aria-label']=`[${text.join(', ')}].join(" ")`;
        }
        for(const child of v.children){assert(typeof child==='object');child.attrs['aria-hidden']='true';}break;
      }
      case 'accessibilityLabel':v.attrs['aria-label']=value(only(signature(n,'')));break;
      case 'accessibilityValue':{const accessible=only(signature(n,''));v.attrs['aria-description']=value(accessible);
        if(v.tag==='button' && accessible._kind==='sequence_expr' && accessible.elements[1]?.then_expr?.value==='Expanded' && accessible.elements[2]?.value==='Collapsed')v.attrs['aria-expanded']=value(accessible.elements[0]);break;}
      default:return fail(n);
    }return v;
  }
  const body=one(members,'body'), tree=view(only(only(body.accessors).body.elements));
  const screen=el('section',[tree],'swift-surface');
  Object.assign(screen.attrs,{'data-reflected-view':'"StartPage"','aria-label':'"Bend keyboard shortcuts"',ref:'root'});
  return [
    '// Generated from BrowserView.swift#StartPage. Run npm run swiftui:generate.',
    'import { Fragment, useState } from "react";',
    'import { ChevronDown } from "lucide-react";',
    'import { GeometryReader, indices, white, useReducedMotion, useSwiftAnimation } from "../../macos/swiftui";',
    'import shortcutGroups from "./shortcuts.json";', '', 'export function StartPage() {',
    ...hooks.map(indent), '  const {root, animate} = useSwiftAnimation();',
    '  return (',indent(indent(render(screen))),'  );','}', '',
  ].join('\n');
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const code=compileStartPage();
  if(process.argv.includes('--check')) assert.equal(fs.readFileSync(output,'utf8'),code,'Stale StartPage; run npm run swiftui:generate');
  else fs.writeFileSync(output,code);
}
