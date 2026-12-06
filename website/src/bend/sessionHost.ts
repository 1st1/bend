import {axis,isBefore,inserting,removing,splitting,replacingNode,type Edge} from "./generated/pane-ops";
import {joinTabs,transferPane,detachPane,split,closePane,setPanePinned,toggleTabPinned,isPanePinned,isPinned} from "./generated/application";
import {leaves,leaf,makeTab,urlOf,type Tab,type Leaf,type Tree,type Workspace,type Action,type Axis} from "./workspace";

// Own the mutable arrays for the duration of a Swift transaction. Layouts are
// persistent trees and their leaves are existing page handles, never cloned.
type PageHandle={id:string;isPinned:boolean;leaf:Leaf;address:string;pinnedAddress:string|null};
const handle=(leaf:Leaf):PageHandle=>({id:leaf.id,isPinned:!!leaf.pinned,leaf,address:urlOf(leaf),pinnedAddress:leaf.pinnedURL??null});
export type NativeTab={id:string;pages:PageHandle[];layout:Tree;focusedPane:string;commandClickPaneID:string|null};
export type NativeSession={workspaces:{id:string;tabs:NativeTab[]}[];selectedTab:string};
export type StoreHost={session:NativeSession;editTab:(id:string,change:(tab:NativeTab)=>void)=>void;existingController:(id:string)=>{address:string}|undefined};
export const isTabPinned=(tab:Tab)=>isPinned({pages:leaves(tab.tree).map(handle)});
export type SessionHost={
  uuid:()=>string; tab:(title?:string,pages?:PageHandle[])=>NativeTab;
  axis:(edge:Edge)=>Axis; isBefore:(edge:Edge)=>boolean; paneIDs:(tree:Tree)=>string[];
  inserting:(layout:Tree,source:string|Tree,target:string,edge:Edge)=>Tree|null;
  removing:typeof removing;page:(address:string)=>PageHandle;
  splitting:(layout:Tree,target:string,pageID:string,axis:Axis)=>Tree;
};
export function sessionTransaction(s:Workspace, a:Extract<Action,{type:'movePane'|'detach'|'joinTabs'|'split'}>|{type:'closePane'|'pin'|'pinPane';id:string}):Workspace {
  const original=new Map(s.tabs.map(t=>[t.id,t]));
  const tabs=s.tabs.map(t=>({id:t.id,layout:t.tree,pages:leaves(t.tree).map(handle),focusedPane:t.focus,commandClickPaneID:t.commandClickPaneID??null}));
  const ws={id:'workspace',tabs}, session:NativeSession={workspaces:[ws],selectedTab:s.active};
  const serial=s.serial+1, pages=new Map(tabs.flatMap(t=>t.pages.map(p=>[p.id,p] as const)));
  const counters=new Map<string,number>();
  const id=(kind:string)=>{const n=counters.get(kind)??0;counters.set(kind,n+1);return `${kind}-${serial}${n?'-'+n:''}`};
  const page=(address:string)=>{const p=handle(leaf(id('p'),address));pages.set(p.id,p);return p};
  const host:SessionHost={uuid:()=>id('split'),page,splitting:(tree,target,pageID,axis)=>splitting(tree,target,pages.get(pageID)!.leaf,axis,host.uuid()),axis,isBefore,removing,paneIDs:t=>leaves(t).map(p=>p.id),
    tab:(_title,items=[page("bend://start")])=>{
      if(items.length!==1)throw Error('Expected a single initial page');
      return {id:id('tab'),pages:items,layout:items[0].leaf,focusedPane:items[0].id,commandClickPaneID:null};
    },
    inserting:(layout,source,target,edge)=>inserting(layout,typeof source==='string'?pages.get(source)!.leaf:source,target,edge,host.uuid()),
  };
  const owner=(page:string)=>tabs.find(t=>t.pages.some(p=>p.id===page))?.id;
  if(a.type==='pin'||a.type==='pinPane'){
    let modified=false;
    const store:StoreHost={session,existingController:id=>pages.get(id),editTab:(id,change)=>{
      const t=tabs.find(t=>t.id===id);if(t)change(t);
    }};
    if(a.type==='pin')toggleTabPinned(store,a.id);else setPanePinned(store,a.id,!isPanePinned(store,a.id));
    const next=s.tabs.map((tab,i)=>{
      let tree=tab.tree;
      for(const p of tabs[i].pages)if(p.isPinned!==!!p.leaf.pinned||p.pinnedAddress!==(p.leaf.pinnedURL??null)){
        tree=replacingNode(tree,p.id,()=>({...p.leaf,pinned:p.isPinned,pinnedURL:p.pinnedAddress??undefined}))!;
      }
      if(tree===tab.tree)return tab;
      modified=true;return {...tab,tree};
    });
    return modified?{...s,tabs:next}:s;
  }
  let applied;
  if(a.type==='split'||a.type==='closePane'){
    const t=tabs.find(t=>t.id===s.active)!, before=t.layout;
    if(a.type==='split')split(host,t,a.axis,null,a.url);else closePane(host,t,a.id);
    applied=before!==t.layout;
  }else if(a.type==='joinTabs')applied=joinTabs(host,session,a.from,a.to,a.pane,a.edge);
  else if(a.type==='detach')applied=detachPane(host,session,a.id,owner(a.id)??'',ws.id,'',a.anchor,a.after);
  else if(a.type==='movePane')applied=transferPane(host,session,a.from,owner(a.from)??'',a.to,owner(a.to)??'',a.edge);
  if(!applied)return s;
  const next=ws.tabs.map(t=>{
    const prior=original.get(t.id)??makeTab(t.id,t.pages[0].leaf);
    return prior.tree===t.layout && prior.focus===t.focusedPane && (prior.commandClickPaneID??null)===t.commandClickPaneID ? prior : {...prior,tree:t.layout,focus:t.focusedPane,commandClickPaneID:t.commandClickPaneID??undefined};
  });
  if(a.type==='split'||a.type==='closePane')return {...s,serial:a.type==='split'?serial:s.serial,tabs:next};
  return {...s,serial,tabs:next,active:session.selectedTab,mru:[session.selectedTab,...s.mru.filter(id=>id!==session.selectedTab && next.some(t=>t.id===id))]};
}
