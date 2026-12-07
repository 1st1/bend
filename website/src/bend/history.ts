import { acceptsCompletedVisit,webSchemes,choiceIndex,retainChoices, combineVisit, firstWeight, nextWeight, visitInsertionIndex,visitEvictionRange, type Choice } from "./generated/history-policy";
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
    visits.splice(visitInsertionIndex(visits,date),0,{url,date,title:title.trim() || url});
    const [start,end]=visitEvictionRange(visits.length);
    visits.splice(start,end-start);
  }
  return {...history,visits};
}
export function recordChoice(history:History, raw:string, typed:string, date:number):History {
  const url=historyURL(raw), query=foldText(typed).trim();
  if(!url || !query || !history.visits.some(v=>v.url===url)) return history;
  const choices=history.choices.slice(),index=choiceIndex(choices,url,query);
  if(index<0)choices.push({url,query,date,weight:firstWeight});
  else choices[index]={...choices[index],date,weight:nextWeight(choices[index].weight)};
  return {...history,choices:retainChoices(choices)};
}
export {clearSiteHistory} from './generated/site-history';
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
