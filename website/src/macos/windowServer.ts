// A small in-page window server. Each content document owns its focus, DOM,
// scroll surfaces and pointer capture. Only immediate same-origin child frames
// are registered; embedded web pages never receive application commands.
export const windowEvent='bend-host-window';
export type WindowClient={setKey:(key:boolean)=>void;canReopen:()=>boolean;perform:(selector:string)=>void;shouldClose:()=>boolean;requestAddress:()=>void};
export type FrameWindow={id:string;window:{isKeyWindow:boolean};store:{requestAddress():void};
  initialURL?:string;width?:number;height?:number;x:number;y:number;layer:number;client?:WindowClient;pendingAddress:boolean};
export class WindowServer {
  windows:FrameWindow[]=[];
  lastActive?:FrameWindow;
  private revision=0;
  private listeners=new Set<()=>void>();
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn)}};
  snapshot=()=>this.revision;
  private update(){this.revision++;for(const fn of this.listeners)fn()}
  uuid=()=>crypto.randomUUID();
  constructor(private key:string){}
  restore(){
    try {const ids:unknown=JSON.parse(sessionStorage.getItem(this.key)??'null');
      if(Array.isArray(ids))for(const id of ids)if(typeof id==='string' && /^[\w-]{1,64}$/.test(id) && !this.windows.some(w=>w.id===id))this.create({id,fresh:false,show:true});
    }catch{/* Storage can be disabled. */}
  }
  save(){try{sessionStorage.setItem(this.key,JSON.stringify(this.windows.map(w=>w.id)))}catch{/* session-only */}}
  // Publish both ownership snapshots and the window list before acknowledging a drop.
  persistTransfer(id:string,sourceKey:string,source:string,targetKey:string,target:string){
    let previous:string|null=null,sourceWritten=false,targetWritten=false;
    try{
      previous=sessionStorage.getItem(sourceKey);
      sessionStorage.setItem(targetKey,target);targetWritten=true;
      sessionStorage.setItem(sourceKey,source);sourceWritten=true;
      sessionStorage.setItem(this.key,JSON.stringify([...this.windows.map(w=>w.id),id]));
      return true;
    }catch{
      if(targetWritten)sessionStorage.removeItem(targetKey);
      if(sourceWritten){if(previous===null)sessionStorage.removeItem(sourceKey);else sessionStorage.setItem(sourceKey,previous)}
      return false;
    }
  }
  create({id,show}:{id:string;fresh:boolean;show:boolean}){
    const offset=(this.windows.length%5)*24;
    const w:FrameWindow={id,x:offset,y:offset,layer:0,window:{isKeyWindow:false},pendingAddress:false,
      store:{requestAddress:()=>{if(w.client)w.client.requestAddress();else w.pendingAddress=true}}};
    this.windows.push(w);if(show)this.activate(w);else this.update();return w;
  }
  openLink(url:string){const w=this.create({id:this.uuid(),fresh:true,show:false});w.initialURL=url;this.activate(w);this.save()}
  place(w:FrameWindow){if(w.window.isKeyWindow)this.update();else this.activate(w)}
  activate(w:FrameWindow){
    if(w.window.isKeyWindow)return;
    if(this.lastActive){this.lastActive.window.isKeyWindow=false;this.lastActive.client?.setKey(false)}
    w.window.isKeyWindow=true;w.client?.setKey(true);this.lastActive=w;w.layer=this.revision+1;this.update();
  }
  attach(w:FrameWindow,client:WindowClient){w.client=client;client.setKey(w.window.isKeyWindow);if(w.pendingAddress){w.pendingAddress=false;client.requestAddress()}this.update()}
  close(w:FrameWindow){
    if(!w.client?.shouldClose())return false;
    this.windows=this.windows.filter(x=>x!==w);if(this.lastActive===w)this.lastActive=undefined;
    const top=[...this.windows].sort((a,b)=>b.layer-a.layer)[0];if(top)this.activate(top);
    this.save();this.update();return true;
  }
}
