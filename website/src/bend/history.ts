import { acceptsCompletedVisit,webSchemes,choiceLimit, combineVisit, firstWeight, nextWeight, visitLimit, type Choice } from "./generated/history-policy";
import { foldText } from "./searchMatch";

type Visit = {url:string; title:string; date:number};
export type History = {visits:Visit[]; choices:Choice[]};
export const emptyHistory = ():History => ({visits:[],choices:[]});

function historyURL(raw:string) {
  const u=URL.parse(raw);
  if(!u || !webSchemes.includes(u.protocol.slice(0,-1)) || !u.hostname) return null;
  u.username=""; u.password="";
  // Foundation doesn't synthesize a slash for an empty authority-relative path.
  return /^https?:\/\/[^/?#]+(?:[?#]|$)/i.test(raw) ? u.href.replace(/\/(?=[?#]|$)/,"") : u.href;
}
export function recordVisit(history:History, raw:string, title:string, date:number):History {
  const url=historyURL(raw);
  if(!acceptsCompletedVisit(raw.startsWith("bend:"),false,url!==null) || !url) return history;
  const first=history.visits[0], visits=history.visits.slice();
  if(first?.url===url && combineVisit(date-first.date)) {
    visits[0]={url,date,title:title.trim() || first.title};
  } else {
    const index=visits.findIndex(v=>v.date < date);
    visits.splice(index<0 ? visits.length : index,0,{url,date,title:title.trim() || url});
    if(visits.length>visitLimit) visits.length=visitLimit;
  }
  return {...history,visits};
}
export function recordChoice(history:History, raw:string, typed:string, date:number):History {
  const url=historyURL(raw), query=foldText(typed).trim();
  if(!url || !query || !history.visits.some(v=>v.url===url)) return history;
  const previous=history.choices.find(c=>c.url===url && c.query===query);
  const choice={url,query,date,weight:previous ? nextWeight(previous.weight) : firstWeight};
  return {...history,choices:[choice,...history.choices.filter(c=>c!==previous)].sort((a,b)=>b.date-a.date).slice(0,choiceLimit)};
}
export function clearSiteHistory(history:History,url:string):History {
  const host=new URL(url).hostname;
  const keep=(v:{url:string})=>{const h=new URL(v.url).hostname;return h!==host && !h.endsWith("."+host);};
  return {visits:history.visits.filter(keep),choices:history.choices.filter(keep)};
}
export const visitedURLs = (history:History)=>[...new Set(history.visits.map(v=>v.url))];

// Seed documents are searchable without creating fictitious visits or choice weights.
export function historyRecords(history:History,seeds: {url:string;title:string}[]) {
  const records=new Map<string,{url:string;title:string;dates:number[]}>();
  for(const {url,title,date} of history.visits) {
    const existing=records.get(url);
    if(existing) existing.dates.push(date); else records.set(url,{url,title,dates:[date]});
  }
  for(const {url,title} of seeds) if(!records.has(url)) records.set(url,{url,title,dates:[]});
  return [...records.values()];
}
