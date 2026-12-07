// Lower the search decisions from History.swift. URL decomposition and Unicode
// string operations use the browser; the component scoring loop stays in Swift.
export function historyMatch(history, opaque, take, expression) {
  const part=(re)=>take(history,re), op=(re)=>take(opaque,re);
  const lower=s=>expression(s).replaceAll('group.text','group').replaceAll('group.pattern.first','group[0]');
  const score=part(/func score\(in components:[^\n]+\{\n([\s\S]*?)\n        \}/)
    .replace(/(^\s*)\/\/[^\n]*/gm,'').replace(/,\n\s*group\.qualifiedScore/g,', group.qualifiedScore');
  function line(s){
    s=lower(s.trim()).replace(/guard (.+) else \{ (return null|continue) \}/,'if (!($1)) { $2 }')
      .replace('if (!(let start = row === 0 ? 0 : preceding)) { continue }','const start = row === 0 ? 0 : preceding; if (start == null) continue;')
      .replace(/for \((\w+), (\w+)\) in (\w+)\.enumerated\(\)/,'for (const [$1,$2] of $3.entries())')
      .replace('for (group, component) in zip(groups, components)','for (const [i,group] of groups.entries())').replace('score += component','score += components[i]')
      .replace('var preceding: Int?', 'let preceding:number|null=null').replace('let quality: Int','let quality:number;')
      .replace('preceding.map { $0 - ', 'preceding == null ? null : preceding - ').replace(/(preceding - \d+) \}/,'$1')
      .replace(/if let adjacent = (.+?), adjacent > \(preceding \?\? Int.min\)/,'const adjacent = $1; if (adjacent != null && adjacent > (preceding ?? -Infinity))')
      .replaceAll('[Int?](repeating: null, count: components.length)','Array<number|null>(components.length).fill(null)')
      .replace('current.includes(where: { $0 !== null })','current.some(v=>v!=null)')
      .replace('previous.compactMap { $0 }.max()','Math.max(...previous.map(v=>v??-Infinity))')
      .replace('matchesHostLabels(hostPrefixes, host: component)','hostMatch(hostPrefixes,component)')
      .replace('opaque[index]?.direct(group) !== null','direct(parts[index],group)')
      .replace(/let first = group\[0\], component.includes\(first\), group.qualifiedScore\(in: FuzzyMatch.Candidate\(component\)\) !== null/,'component.includes(group[0]) && addressScore(group,"",component)!=null')
      .replaceAll(', index ===',' && index ===').replace(', hostMatch',' && hostMatch').replace(/\bvar /g,'let ')
      .replace(/\bif (?!\()(.+?) \{/,'if ($1) {');
    return s;
  }
  const gate=part(/guard path.count (.+?) else/), groups=part(/guard groups.count (.+?) else/);
  const limit=part(/percentEncodedPath.prefix\((\d+)\)/), tiers=part(/pathTier = (addressPrefix[^\n]+)/);
  // Keep the literal/domain/home-page precedence in source order, including bonuses.
  const rank=part(/(if domainQuery && suggestion.isFuzzyMatch[\s\S]*?if suggestion.isPathMatch \{ match = pathTier \})/)
    .replace(/\n\s+\|\|/g,' ||').split('\n').map(s=>expression(s).replaceAll('suggestion.','')
      .replaceAll('text.homePage','home').replaceAll('text.host','h').replaceAll('text.foldedURL','full').replaceAll('text.display','shown')
      .replace('!query.isEmpty','query.length > 0').replaceAll('Self.matchesHostLabels(hostPrefixes, host: h)','hostMatch(prefixes,h)')
      .replace('var match','let tier').replace(/\bmatch\b/g,'tier').replaceAll(', ',' && ').replace(/if (.+?) \{/,'if ($1) {')).join('\n    ');
  const ipGuard=expression(part(/guard partial \? (.+?) else/)).replace(/\((\d+)\.\.\.(\d+)\).includes\(octets.length\)/,'octets.length >= $1 && octets.length <= $2');
  const ipBody=part(/return octets.enumerated\(\).allSatisfy \{ index, octet in([\s\S]*?)\n        \}/);
  const ipv4=expression(ipBody).replace('octet.isEmpty','!octet.length').replace(/if (.+?) \{/,'if ($1) {').replace('return true }','return true }\n    ')
    .replace(/\((\d+)\.\.\.(\d+)\).includes\(octet.length\)/,'octet.length >= $1 && octet.length <= $2')
    .replace('octet.utf8.allSatisfy { (48...57).includes($0) }','/^\\d+$/.test(octet)').replace(/Int\(octet\).map \{ \$0 (.+?) \} === true/,'+octet $1');
  const token=op(/pattern: "([^"]+)"/), minimum=op(/word.utf16.count >= (\d+)/);
  const opacity=op(/let hex = bytes.filter[^\n]+\n([\s\S]*?)\n    \}/)
    .replace(/\((\d+)\.\.\.(\d+)\)\.contains\(\$0( \| 32)?\)/g,(_,lo,hi,fold)=>`(${lo}<=(b${fold??''}) && (b${fold??''})<=${hi})`)
    .replace(/(hex|bytes)\.(contains|allSatisfy)\(?\s*(?:where: )?\{ (.+?) \}\)?/g,(_,v,op,body)=>`${v}.${op==='contains'?'some':'every'}(b=>${body.replaceAll('$0','b')})`)
    .replace(/if hex.count ([^\n]+), hex.every\((.+?)\),\n\s*(hex.count [^\n]+?) \{/,'if (hex.length $1 && hex.every($2) && ($3)) {')
    .replaceAll('.count ','.length ').replace(/guard bytes.length >= (\d+) else \{ return false \}/,'if (bytes.length < $1) return false;')
    .replace('Dictionary(bytes.map { ($0, 1) }, uniquingKeysWith: +)','new Map<number,number>(); for(const b of bytes)counts.set(b,(counts.get(b)??0)+1)')
    .replace('token.split(whereSeparator: { $0 == "-" || $0 == "_" })','token.split(/[-_]/)')
    .replaceAll(/wordSlug.contains\(where: \{ \$0.length >= (\d+) \}\)/g,'wordSlug.some(v=>v.length >= $1)')
    .replace(/guard (.+) else \{ return false \}/,'if (!($1)) return false')
    .replace('Double(bytes.count)','token.length').replace('counts.values.reduce(0.0) { sum, n in','[...counts.values()].reduce((sum,n)=>{').replace('Double(n)','n').replace('log2(p)','Math.log2(p)').replace('}\n        return entropy','},0)\n        return entropy');
  return `import {foldText,addressScore} from '../searchMatch';
const display=(s:string)=>s.replace(/^https?:\\/\\//i,'');
function decoded(s:string){try{return decodeURIComponent(s)}catch{return s}}
function isOpaque(token:string){const bytes=Array.from(token,c=>c.charCodeAt(0)),hex=bytes.filter(b=>b!==${op(/let hex = bytes.filter \{ \$0 != (\d+)/)});\n${opacity}\n}
function indexed(text:string,start=0){
  const spans:{at:number;end:number}[]=[];
  const masked=text.slice(0,start)+text.slice(start).replace(/${token}/g,(v,i)=>{if(!isOpaque(v))return v;const at=foldText(text.slice(0,i+start)).length;spans.push({at,end:at+v.length});return '\\ufffc'});
  return {masked,spans,original:foldText(text)};
}
type Indexed=ReturnType<typeof indexed>;
function direct(t:Indexed,word:string){
  if(word.length<${minimum} || !t.spans.length)return false;
  for(let i=t.original.indexOf(word);i>=0;i=t.original.indexOf(word,i+1)){
    const overlaps=t.spans.map(s=>Math.min(s.end,i+word.length)-Math.max(s.at,i)).filter(n=>n>0);
    if(overlaps.length && overlaps.every(n=>n>=${minimum}))return true;
  }return false;
}
const indexURL=(s:string)=>indexed(s,s.match(/^(?:https?:\\/\\/)?[^/?#]*/i)![0].length);
const domain=(s:string)=>/^(?:[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?\\.)+\\p{L}(?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?$/u.test(display(s));
const hostMatch=(p:string[],h:string)=>p.length>0 && h.split('.').some((_,i,labels)=>p.every((s,j)=>labels[i+j]?.startsWith(s)));
function componentScore(groups:string[],components:string[],parts:Indexed[],hostPrefixes:string[],anchored:boolean):number|null {
${score.split('\n').filter(s=>s.trim()).map(s=>' '.repeat(2+Math.max(0,(s.search(/\S/)-12)/2))+line(s)).join('\n')}
}
export function historyMatcher(query:string){
  const words=query.split(/\\s+/u).filter(Boolean),addressQuery=display(query),host=addressQuery.split(/[/:?#]/)[0],prefixes=host.split('.').filter(Boolean);
  const ipv4=(v:string,partial:boolean)=>{const octets=v.split('.');return (partial ? ${ipGuard}) && octets.every((octet,index)=>{${ipv4}})};
  const ip=ipv4(host,true)&& !/\\s/u.test(query),hasScheme=query.includes('://'),onlyHost=addressQuery===host||addressQuery===host+'/',domainQuery=domain(query);
  const word=words[0]??'',scheme=word.match(/^https?:\\/\\//)?.[0],path=display(word),groups=path.split('/').filter(Boolean);
  const pathQuery=path.length ${expression(gate).replaceAll(', !',' && !')} && groups.length ${groups};
  const pathPrefixes=domain(groups[0]??'')?groups[0].split('.'):[];
  return (address:string,title:string,original:string)=>{
    const u=new URL(address),raw=indexURL(decoded(address)),h=foldText(u.hostname),full=foldText(raw.spans.length?raw.masked:address),shown=display(full);
    const t=title===original || title===display(original)?indexURL(title).masked:title;
    const home=u.pathname==='/'&&!/[?#]/.test(address),hay=foldText(t+' '+raw.masked);
    let isFuzzyMatch=false,isPathMatch=false,pathTier=0,fuzzy=0;
    if(ip){if(!ipv4(h,false)||!(hasScheme?full:shown).startsWith(query))return null}
    else if(domainQuery && !(hasScheme?full:h).startsWith(query)){if(hasScheme&&!full.startsWith(query.split(':')[0]+'://')||!hostMatch(prefixes,h))return null;isFuzzyMatch=true}
    const literal=ip||domainQuery||words.every(w=>direct(raw,w)||hay.includes(w));
    const score=(terms:string[],url:string)=>words.join('').length>${part(/words.joined\(\).count <= (\d+)/)}?null:addressScore(terms.filter(w=>!direct(raw,w)).join(' '),t,url);
    if(pathQuery){
      if(scheme&&!full.startsWith(scheme))return null;
      const parts=[indexed(h,h.length),...u.pathname.slice(0,${limit}).split('/').filter(Boolean).map(s=>indexed(decoded(s)))],components=parts.map(p=>foldText(p.masked));
      const addressPrefix=shown.startsWith(query)||full.startsWith(query),anchored=addressPrefix||(h.startsWith(groups[0])||hostMatch(pathPrefixes,h))&&groups.slice(1).every((g,i)=>components[i+1]?.startsWith(g));
      const value=componentScore(groups,components,parts,pathPrefixes,anchored);
      if(value!=null){const extra=words.length>1?score(words.slice(1),display(raw.masked)):0;if(extra==null)return null;fuzzy=value+extra;pathTier=${tiers};isPathMatch=true;isFuzzyMatch=!literal}
      else if(!literal)return null;
    }else if(!literal){const value=score(words,hasScheme?raw.masked:display(raw.masked));if(value==null)return null;fuzzy=value;isFuzzyMatch=true}
    ${rank}
    return {fuzzy,tier,isPathMatch,isFuzzyMatch};
  };
}`;
}
