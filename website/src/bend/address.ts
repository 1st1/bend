import * as policy from "./generated/address-policy";
import native from "./generated/actions.json";
import { addressScore, foldText } from "./searchMatch";
import { historyRecords, type History } from "./history";
import { adaptiveScores, compareRank, usageScore } from "./generated/history-policy";

type Intent = {visit:boolean; direct:boolean; url:string};
export type AddressRecord = {url:string; title:string};
export type AddressRow = AddressRecord & {detail:string; kind:"history"|"action"|"native"};
const display = (url:string) => url.replace(/^https?:\/\//i, "");
function search(query:string, direct:boolean): Intent {
  // Foundation URLQueryItem, including the search provider's form-data '+' escape.
  const encoded = encodeURIComponent(query).replace(/%(24|2C|2F|3A|3B|3F|40)/gi,m=>decodeURIComponent(m));
  return {visit:false,direct,url:`${policy.endpoint}?${policy.queryKey}=${encoded}`};
}
function visit(raw:string): Intent|null {
  try {
    const url = new URL(raw);
    const explicit = raw.match(/^([^:/?#]+):\/\/([^/?#]+)([\s\S]*)$/);
    if (!explicit || !policy.schemes.includes(url.protocol.slice(0,-1)) || !url.hostname) return null;
    // Preserve the spelling of an ASCII authority (including a trailing dot,
    // case and explicit port), as Foundation does. URL provides IDNA and escaping.
    const authority = /^[\x21-\x7e]+$/.test(explicit[2]) && !explicit[2].includes('\\') ? explicit[2] : url.host;
    const tail = url.href.slice(url.href.indexOf('/',url.protocol.length+2));
    return {visit:true,direct:true,url:`${explicit[1]}://${authority}${explicit[3].startsWith('/') ? tail : tail.slice(1)}`};
  } catch { return null; }
}
export function classify(query:string): Intent|null {
  query=query.trim();
  if(!query) return null;
  const text = Object.hasOwn(policy.aliases,query) ? policy.aliases[query] : query;
  if (/^[^/?#]*:\/\//u.test(text)) {
    if (native.nativePages.some(page=>page.url===text)) return {visit:true,direct:true,url:text};
    return visit(text);
  }
  if (/\s/u.test(text)) return search(query,false);
  const authority = text.split(/[/?#]/u,1)[0], name = authority.split(':',1)[0].toLowerCase();
  let bareIPv6=false;
  if (authority.includes(':') && !authority.includes('[')) {
    try { bareIPv6 = new URL(`https://[${authority}]/`).hostname.startsWith('['); } catch { /* not an IPv6 literal */ }
  }
  if(policy.needsMoreHost(name,text) || !policy.looksLikeHost(bareIPv6,authority,name)) return search(query,false);
  const address = bareIPv6 ? `[${authority}]${text.slice(authority.length)}` : text;
  const parsed = visit('https://'+address);
  if(!parsed || authority.includes('@') || authority.includes('\\')) return search(query,true);
  const hostPort = (bareIPv6 ? `[${authority}]` : authority).match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/u);
  if(!hostPort || (hostPort[2] && Number(hostPort[2])>65535)) return search(query,true);
  const url = new URL(parsed.url), ipv6 = url.hostname.startsWith('[');
  const host = (/^[\x00-\x7f]+$/.test(hostPort[1]) ? hostPort[1] : url.hostname).toLowerCase().replace(/\.$/,'');
  const labels = host.split('.');
  const ipv4 = labels.length===4 && labels.every(n=>/^(?:0|[1-9]\d{0,2})$/.test(n) && Number(n)<=255);
  if(!ipv4 && !ipv6 && !policy.validDNS(host,labels,labels.at(-1)!)) return search(query,true);
  if(policy.isLocal(host,ipv4,url.hostname==='[::1]')) return {...parsed,url:'http:'+parsed.url.slice(6)};
  return parsed;
}

export function rankedHits(history:History,query:string,now:number,seeds:AddressRecord[]=[]) {
  const key=foldText(query).trim(), words=key.split(/\s+/u).filter(Boolean);
  const records=historyRecords(history,seeds), boosts=adaptiveScores(history.choices,key,now);
  const hostQuery=display(key), prefixes=hostQuery.split('.');
  const domain=prefixes.length>=2 && /^\p{L}/u.test(prefixes.at(-1)!) &&
    prefixes.every(l=>/^[\p{L}\p{N}-]+$/u.test(l) && !l.startsWith('-') && !l.endsWith('-'));
  return records.flatMap(item=>{
    if(!/^https?:\/\//i.test(item.url)) return [];
    const detail=display(item.url), address=detail.toLowerCase(), alias=address.replace(/^www\./,''), full=item.url.toLowerCase();
    let domainFuzzy=false;
    if(domain) {
      const host=new URL(item.url).host.toLowerCase(), labels=host.split('.');
      if (key.includes('://') && !full.startsWith(key.split(':')[0]+':')) return [];
      if (!(key.includes('://') ? full.startsWith(key) : host.startsWith(key))) {
        if (!labels.some((_,i)=>prefixes.every((p,j)=>labels[i+j]?.startsWith(p)))) return [];
        domainFuzzy=true;
      }
    }
    const haystack=foldText(item.title+' '+full);
    const literal=words.every(w=>haystack.includes(w));
    const path=key.replace(/^https?:\/\//,'').split('/').filter(Boolean);
    const groups=address.split('/');
    // Path abbreviations are ordered: "github/jit" can match github.com/.../jit.
    let at=0;
    const isPathMatch=path.length>=2 && !/[\s?#]/.test(key) && path.every(p=>{
      while(at<groups.length) if(groups[at++].includes(p)) return true;
      return false;
    });
    const fuzzy=key && !literal && !isPathMatch ? addressScore(key,item.title,detail) : 0;
    if(fuzzy===null) return [];
    const prefix=[address,alias,full].some(s=>s.startsWith(key));
    const tier=!key?0:isPathMatch?5:prefix?2:literal?1:0;
    return [{...item,detail,kind:'history' as const,isFuzzyMatch:domainFuzzy || !literal,isPathMatch,tier,fuzzy,
      usage:usageScore(item.dates,boosts.get(item.url) ?? 0,now),lastVisited:item.dates[0] ?? -Infinity}];
  }).sort(compareRank).slice(0,policy.historyLimit);
}
function completionFor(query:string,url:string) {
  if(!policy.canComplete(query)) return null;
  const detail=display(url);
  const candidates=query.includes('://')?[url]:[detail,detail.replace(/^www\./,'')];
  const text=candidates.find(s=>s.length>query.length && s.toLowerCase().startsWith(query.toLowerCase()));
  return text ? query+text.slice(query.length) : null;
}
export function addressModel(typed:string, history:History, allowAutofill:boolean, now:number, seeds:AddressRecord[]=[]) {
  const query=typed.trim(), intent=classify(query), hits=rankedHits(history,query,now,seeds);
  let rows:AddressRow[]=[...hits], selected:number=policy.initialSelection, completion:string|null=null;
  if(intent) {
    let promote=false;
    if(!intent.visit && policy.canPromote(allowAutofill,intent.direct) && hits[0]) {
      completion=completionFor(typed,hits[0].url);
      promote=policy.promoteHit(hits[0],completion);
    }
    rows.splice(policy.directIndex(promote),0,{kind:'action',url:intent.url,...policy.directCopy(intent.visit,query)});
    selected=policy.directSelection;
  }
  const preferred:AddressRow[]=[];
  for(const page of native.nativePages) {
    const placement=policy.nativePlacement(query,page.title,page.url);
    if(!placement) continue;
    const row:AddressRow={...page,detail:page.url,kind:'native'};
    if(placement==='preferred') {
      // Swift direct rows carry the original query (not its resolved destination).
      rows=rows.filter(r=>!(r.kind==='action' && query===page.url));
      preferred.push(row);
    } else rows.push(row);
  }
  if(preferred.length) {rows.unshift(...preferred);selected=0;completion=null;}
  return {rows,selected,completion};
}
