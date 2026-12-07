import {emptyHistory,type History} from './history';
import {choiceLimit,inheritsHistory,visitLimit} from './generated/history-policy';
import {reducer,type Action,type Workspace} from './workspace';

// A single owner per simulated desktop, independent of the first or key window.
// Do not use storage events for ordering: two guests can navigate in one tick.
export class DesktopHistory {
  private value:History;
  private listeners=new Set<()=>void>();
  private key='bend.desktop.v1.history';
  constructor(private storage:Storage){
    this.value=emptyHistory();
    try{
      const raw=storage.getItem(this.key);
      if(raw){
        const saved=JSON.parse(raw);
        if(Array.isArray(saved?.visits)&&Array.isArray(saved.choices)){this.value=saved;return}
      }
      // Old builds forked the same history at tear-off. Import common entries
      // once, plus any visits made independently after the fork.
      const visits=new Map<string,History['visits'][number]>(),choices=new Map<string,History['choices'][number]>();
      for(const id of JSON.parse(storage.getItem('bend.desktop.v1.windows')??'[]')){
        const h=JSON.parse(storage.getItem('bend.desktop.v1.window.'+id)??'null')?.history as History|undefined;
        for(const v of h?.visits??[])visits.set(JSON.stringify([v.date,v.url]),v);
        for(const c of h?.choices??[]){const k=JSON.stringify([c.query,c.url]);if((choices.get(k)?.date??-Infinity)<c.date)choices.set(k,c)}
      }
      this.value={visits:[...visits.values()].sort((a,b)=>b.date-a.date).slice(0,visitLimit),
        choices:[...choices.values()].sort((a,b)=>b.date-a.date).slice(0,choiceLimit)};
      storage.setItem(this.key,JSON.stringify(this.value));
    }catch{/* Keep the live desktop usable when storage is unavailable. */}
  }
  snapshot=()=>this.value;
  view(local:Workspace){return local.history===this.value?local:{...local,history:this.value}}
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn)}};
  apply(local:Workspace,action:Action & {at?:number}){
    const current=this.value;
    const next=reducer(this.view(local),action);
    // Installing a window layout is not a profile edit.
    if(action.type==='didTearOff'||action.type==='reset')return {...next,history:current};
    if(next.history!==current){
      this.value=next.history;
      try{this.storage.setItem(this.key,JSON.stringify(this.value))}catch{/* memory-only */}
      for(const fn of this.listeners)fn();
    }
    return next;
  }
}
export function parentHistory(parent:DesktopHistory|undefined,isPrivate=false){
  return inheritsHistory(isPrivate,!!parent)?parent:undefined;
}
