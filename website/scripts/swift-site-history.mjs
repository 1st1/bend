import assert from 'node:assert/strict';

// Lower SiteDisplayDomain's suffix walk. Browser URL parsing and Set lookup
// replace Foundation and its fixed-width binary search; rule precedence and
// the selected label lengths are taken from the Swift body.
export function siteHistory(src,take){
  const snapshot=src('BrowseCore/PublicSuffixSnapshot');
  const rules=[...snapshot.matchAll(/case (\d+): return """\n([\s\S]*?)\n"""/g)].flatMap(([,width,rows])=>{
    const values=rows.split('\n');assert(values.every(v=>v.length===Number(width)));return values;
  });
  assert(rules.length>0);
  const label=take(src('BrowseCore/SiteDisplayDomain'),/func label\(for url: URL\) -> String\? \{\n([\s\S]*?)\n    \}/)
    .replace('guard let original = url.host?.lowercased() else { return nil }','const original=url?.hostname.toLowerCase(); if(!original)return null;')
    .replace('original.trimmingCharacters(in: CharacterSet(charactersIn: "."))',"original.replace(/^\\.+|\\.+$/g,'')")
    .replace('host.allSatisfy({ $0.isNumber || $0 == "." })',"/^[0-9.]*$/.test(host)")
    .replace('"[\\(host)]"','`[${host}]`')
    .replace('host.split(separator: ".", omittingEmptySubsequences: false)',"host.split('.')")
    .replace(/guard (.+?) else \{ return original \}/g,(_,c)=>`if(!(${c.replace(', ',' && ')}))return original;`)
    .replace('for index in labels.indices {','for(const index of labels.keys()){')
    .replace('labels[index...]','labels.slice(index)')
    .replaceAll('.joined(separator: ".")',".join('.')")
    .replaceAll('labels.count','labels.length')
    .replaceAll('labels.suffix(', 'labels.slice(-(')
    .replace(/(labels\.slice\(-\(.+?)\)\.join/g,'$1)).join')
    .replaceAll('.contains(','.includes(').replaceAll('.hasPrefix(','.startsWith(')
    .replaceAll('containsRule(','rules.has(')
    .replace(/\b(min|max)\(/g,'Math.$1(')
    .replace(/if (?!\()(.+?) \{/g,(_,c)=>`if (${c.replace(', ',' && ')}) {`);
  const clear=take(src('BrowseCore/History'),/func clear\(site: String\) \{([\s\S]*?)\n    \}/);
  const body=/^\s*func matches\(_ address: String\) -> Bool \{\s*URL\(string: address\)\.flatMap\(SiteDisplayDomain.label\) (==|!=) site\s*\}([\s\S]*)\brebuildRecords\(\)\s*$/.exec(clear);
  assert(body,'Unsupported native history deletion');
  const [,compare,mutations]=body;
  const edits=mutations.trim().split('\n').map(line=>{
    const match=/^(visits|choices)\.removeAll \{ matches\(\$0.url\) \}$/.exec(line.trim());
    assert(match,`Unsupported native history edit: ${line}`);
    return `${match[1]}:history.${match[1]}.filter(entry=>!matches(entry.url))`;
  });
  const schemes=take(src('BrowseCore/WebsitePermission'),/(\[[^\n]+?\])\.contains\(scheme\)/);
  return `${snapshot.slice(snapshot.indexOf('// This Source'),snapshot.indexOf('enum PublicSuffixSnapshot'))}
import type {History} from '../history';
const rules=new Set(${JSON.stringify(rules.join(' '))}.split(' '));
export function siteLabel(url:URL|null):string|null {
${label}
}
export function clearSiteHistory(history:History,address:string):History {
  const url=URL.parse(address);
  if(!url || !${schemes}.includes(url.protocol.slice(0,-1)))return history;
  const site=siteLabel(url);if(!site)return history;
  const matches=(entry:string)=>siteLabel(URL.parse(entry)) ${compare==='=='?'===':'!=='} site;
  return {...history,${edits.join(',')}};
}`;
}
