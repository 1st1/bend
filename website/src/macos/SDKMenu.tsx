import {Fragment,useEffect,useState} from 'react';
import {createMenuController,Menu,MenuContent,MenuItem,MenuSub,MenuSubTrigger,MenuSubContent,MenuRadioGroup,MenuRadioItem,MenuSeparator} from '@ui-sdk/react/menu';
import type {Entry,MenuProps} from './ContextMenu';

// Paint the AppKit luminosity material against the actual page, outside the
// popover’s isolated top layer. The SDK owns placement; follow its rectangle.
function material(menu:HTMLDivElement|null){
  if(!menu)return;
  const glass=menu.ownerDocument.createElement('div');glass.className='menu-material';glass.ariaHidden='true';menu.ownerDocument.body.append(glass);
  const sync=()=>{const r=menu.getBoundingClientRect();Object.assign(glass.style,{left:`${r.x}px`,top:`${r.y}px`,width:`${r.width}px`,height:`${r.height}px`})};
  const resize=new ResizeObserver(sync),position=new MutationObserver(sync);resize.observe(menu);position.observe(menu,{attributes:true,attributeFilter:['style']});sync();
  return ()=>{position.disconnect();resize.disconnect();glass.remove()};
}
function Items({entries}:{entries:Entry[]}){
  if(entries.length && entries.every(e=>e.checked!==undefined))return <MenuRadioGroup value={entries.find(e=>e.checked)?.label} onValueChange={value=>entries.find(e=>e.label===value)?.run?.()}>
    {entries.map(e=><MenuRadioItem key={e.label} value={e.label} render={<button/>} closeOnSelect>{e.label}</MenuRadioItem>)}
  </MenuRadioGroup>;
  return entries.map(e=><Fragment key={e.label}>
    {e.divider && <MenuSeparator render={<hr/>}/>}
    {e.choices ? <MenuSub><MenuSubTrigger render={<button/>} aria-label={e.label}>{e.label}<span aria-hidden="true">›</span></MenuSubTrigger>
      <MenuSubContent ref={material} className="workspace-menu submenu" aria-label={e.label}><Items entries={e.choices}/></MenuSubContent></MenuSub> :
      <MenuItem value={e.label} label={e.label} render={<button disabled={e.disabled}/>} disabled={e.disabled} closeOnSelect={!e.keep} onSelect={e.run}>{e.label}</MenuItem>}
  </Fragment>);
}
export default function SDKMenu({at,label,entries,header,onClose,finalFocus}:MenuProps){
  const [previous]=useState(()=>document.activeElement as HTMLElement);
  const [controller]=useState(()=>createMenuController());
  useEffect(()=>{void controller.open({focus:"popup"})},[controller]);
  return <Menu controller={controller} loop onOpenChange={open=>{if(!open)onClose()}}>
    <MenuContent ref={material} className="workspace-menu" aria-label={label} anchor={at} side="bottom" align="start" sideOffset={0} finalFocus={finalFocus??(()=>previous)} onContextMenu={e=>e.preventDefault()}>
      {header}<Items entries={entries}/>
    </MenuContent>
  </Menu>;
}
