import {DesktopHistory,parentHistory} from "./desktopHistory";
type GuestFrame=HTMLIFrameElement & {historyParent?:DesktopHistory};
import {permitsTearOff} from "./generated/sidebar-drag";
import {containsPoint} from "./geometry-primitives";
import {serializeWorkspace} from "./restoreWorkspace";
import {webLink} from "./linkTarget";
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import Bend,{type WorkspaceControls} from './Bend';
import native from './generated/actions.json';
import * as swift from './generated/application';
import {WindowServer,windowEvent,type FrameWindow,type WindowClient} from '../macos/windowServer';
import {type Workspace,tabPinned,activeTab} from './workspace';
import type {MenuTarget} from './windowHost';
import {HostApplication} from '../macos/application';
import { CloseWindow } from '../macos/Controls';
import './desktop.css';

const menu={newWindow:swift.menu_newWindow,newTab:swift.menu_newTab,openLocation:swift.menu_openLocation,
  splitRight:swift.menu_splitRight,splitBelow:swift.menu_splitBelow,closeTab:swift.menu_closeTab,zoomPane:swift.menu_zoomPane};
const selectors=native.main.filter(row=>Object.hasOwn(menu,row.id)||row.id==='reopenClosed');
const prefix='bend.desktop.v1.';
export const guestStorageKey=(id:string)=>prefix+'window.'+id;

export function Desktop(){
  const [history]=useState(()=>new DesktopHistory(sessionStorage));
  const [server]=useState(()=>{
    const s=new WindowServer(prefix+'windows');
    const restore={browserWindowsReady:false,browserWindows:{restore(show:boolean){
      s.restore();if(!s.windows.length)swift.newWindow(s,show);
    }},openPendingExternalURLs(){/* This host receives no OS open-URL events. */}};
    swift.main({application:new HostApplication(),applyInputPreferences(){/* DOM supplies pointer and key events. */},
      delegate:()=>({applicationDidFinishLaunching:()=>swift.restoreBrowserWindows(restore)})});
    return s;
  });
  useSyncExternalStore(server.subscribe,server.snapshot);
  const [notice,setNotice]=useState('');
  const front=swift.active(server) as FrameWindow|undefined;
  const create=()=>{swift.newWindow(server);setNotice('')};
  const close=(w:FrameWindow)=>{
    if(server.close(w)){try{sessionStorage.removeItem(guestStorageKey(w.id))}catch{}setNotice('')}
    else setNotice('Unpin the tabs in this window before closing it.');
  };
  return <main className="app-desktop" style={{backgroundImage:`url("${import.meta.env.BASE_URL}golden-gate.jpg")`}}>
    <nav aria-label="Application commands"><strong>Bend</strong>
      {selectors.map(({id,title})=><button key={id} disabled={id!=='newWindow' && (!front?.client || (id==='reopenClosed' && !front.client.canReopen()))} onClick={()=>id==='newWindow' && !front?.client ? create() : front?.client?.perform(id)}>{title}</button>)}
      <button disabled={!front?.client} onClick={()=>front&&close(front)}>Close Window</button>
      {server.windows.length>1 && <select aria-label="Active window" value={front?.id} onChange={e=>{
        const w=server.windows.find(v=>v.id===e.target.value);if(w)server.activate(w);
      }}>{server.windows.map((w,i)=><option key={w.id} value={w.id}>Window {i+1}</option>)}</select>}
    </nav>
    {notice && <output role="status">{notice}</output>}
    <div className="desktop-space">{server.windows.map((w,i)=><Frame history={history} key={w.id} w={w} index={i} server={server} create={create} close={()=>close(w)}/>)}</div>
  </main>;
}
function Frame({w,index,server,create,close,history}:{history:DesktopHistory;w:FrameWindow;index:number;server:WindowServer;create:()=>void;close:()=>void}){
  const frame=useRef<HTMLIFrameElement>(null),box=useRef<HTMLDivElement>(null);
  const callbacks=useRef({create,close});callbacks.current={create,close};
  useLayoutEffect(()=>{
    const f=frame.current! as GuestFrame;f.historyParent=history;
    function message(e:Event){const msg=(e as CustomEvent).detail;
      if(msg==='activate')server.activate(w);
      else if(msg?.tearOff){
        const drop=msg.tearOff,el=box.current!,space=el.parentElement!.getBoundingClientRect();
        const overWindow=Array.from(el.parentElement!.querySelectorAll('.desktop-window')).some(other=>containsPoint(other.getBoundingClientRect(),drop));
        if(!permitsTearOff(true,containsPoint(space,drop),overWindow))return;
        const x=Math.max(0,Math.min(drop.x-space.left-160,space.width-el.offsetWidth));
        const y=Math.max(0,Math.min(drop.y-space.top-124,space.height-el.offsetHeight));
        if(drop.transfer.kind==='transfer'){
          const id=server.uuid();
          if(!server.persistTransfer(id,guestStorageKey(w.id),serializeWorkspace(drop.transfer.source,!!parentHistory(history)),
              guestStorageKey(id),serializeWorkspace(drop.transfer.detached,!!parentHistory(history))))return;
          const next=server.create({id,fresh:true,show:false});next.x=x;next.y=y;next.width=el.offsetWidth;next.height=el.offsetHeight;
          server.activate(next);
        }else{
          // Reuse the last frame but install the same destination session as native.
          try{sessionStorage.setItem(guestStorageKey(w.id),serializeWorkspace(drop.transfer.detached,!!parentHistory(history)))}catch{return}
          const r=el.getBoundingClientRect();w.x+=x-(r.left-space.left);w.y+=y-(r.top-space.top);server.place(w);
        }
        drop.accepted=true;
      }
      else if(msg==='newWindow')callbacks.current.create();
      else if(webLink(msg?.openLink))server.openLink(msg.openLink);
      else if(msg==='close')callbacks.current.close();
      else if(msg?.client)server.attach(w,msg.client);
      else if(typeof msg?.translate==='string'){
        const el=box.current!, space=el.parentElement!, [x,y]=msg.translate.split(' ').map(parseFloat);
        // Keep a reachable piece of the titlebar inside the simulated screen.
        if(Number.isFinite(x)&&Number.isFinite(y))el.style.translate=`${Math.min(space.clientWidth-60-w.x,Math.max(60-el.offsetWidth-w.x,x))}px ${Math.min(space.clientHeight-32-w.y,Math.max(-w.y,y))}px`;
      }
    }
    f.addEventListener(windowEvent,message);return()=>f.removeEventListener(windowEvent,message);
  },[server,w,history]);
  return <div ref={box} className="desktop-window" data-key={w.window.isKeyWindow} style={{left:w.x,top:w.y,width:w.width,height:w.height,zIndex:w.layer}}>
    <iframe data-bend-window="" title={`Bend window ${index+1}`} ref={frame} src={`?app-window=${encodeURIComponent(w.id)}${w.initialURL?`&link=${encodeURIComponent(w.initialURL)}`:''}`} />
  </div>;
}
function notify(detail:unknown){window.frameElement?.dispatchEvent(new CustomEvent(windowEvent,{detail}))}
export function Guest({id}:{id:string}){
  const [key,setKey]=useState(()=>window.frameElement?.parentElement?.dataset.key!=='false');
  return <CloseWindow.Provider value={()=>notify('close')}><Bend historyOwner={parentHistory((window.frameElement as GuestFrame|null)?.historyParent)} windowKey={key} windowStorage={guestStorageKey(id)} initialURL={webLink(new URLSearchParams(location.search).get('link'))??undefined} onNewWindow={url=>notify(url?{openLink:url}:'newWindow')} onWindowMove={translate=>notify({translate})}>
    {(surface,controls,state,zoom)=><GuestContent setKey={setKey} controls={controls} state={state} zoom={zoom}>{surface}</GuestContent>}
  </Bend></CloseWindow.Provider>;
}
function GuestContent({children,controls:c,state:s,zoom,setKey}:{setKey:(key:boolean)=>void;children:React.ReactNode;controls:WorkspaceControls;state:Workspace;zoom:(id:string)=>void}){
  const tab=activeTab(s);
  const target:MenuTarget={browserWindows:{newWindow:()=>notify('newWindow')},store:{selectedTab:{id:tab.id,focusedPane:tab.focusedPane},
    requestAddress:()=>c.open('address'),newTab:()=>c.send({type:'new',url:'bend://start'}),
    split:c.split,closeTab:id=>c.send({type:'closeTab',id}),toggleZoom:zoom}};
  const client=useRef<WindowClient>(null);
  const canReopen=!!s.closedItems?.length;
  client.current={setKey,canReopen:()=>canReopen,requestAddress:target.store.requestAddress,shouldClose:()=>swift.windowShouldClose({store:{session:{workspaces:[{tabs:s.workspaces[0].tabs.map(t=>({isPinned:tabPinned(t)}))}]}}},null),
    perform:id=>{if(id==='reopenClosed' && canReopen){c.open(null);c.send({type:'reopenClosed'});return}if(Object.hasOwn(menu,id))menu[id as keyof typeof menu](target)}};
  useEffect(()=>{
    notify({client:{setKey,canReopen:()=>client.current!.canReopen(),requestAddress:()=>client.current!.requestAddress(),shouldClose:()=>client.current!.shouldClose(),perform:(id:string)=>client.current!.perform(id)}});
    const activate=()=>notify('activate');window.addEventListener('focus',activate);document.addEventListener('pointerdown',activate,true);
    return()=>{window.removeEventListener('focus',activate);document.removeEventListener('pointerdown',activate,true)};
  },[canReopen]);
  return <div className="desktop-guest">{children}</div>;
}
