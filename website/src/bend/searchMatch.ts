import { matchUnits, searchRules as rules } from "./generated/fuzzy";

const words = (s: string) => s.trim().split(/\s+/u).filter(Boolean);
// The native command palette uses literal words, unlike history suggestions.
export const fits = (query:string, text:string) => words(query).every(w=>text.toLowerCase().includes(w.toLowerCase()));
const segmenter = new Intl.Segmenter("en", {granularity:"grapheme"});
const normalize = (s:string) => s.normalize("NFD").toLowerCase().replace(/\p{M}/gu, "").replace(/ß/g,"ss").replace(/ς/g,"σ").normalize("NFC");
export { normalize as foldText };
const units = (s:string) => Array.from(segmenter.segment(s), p=>p.segment);
const alphanumeric = (s:string) => /[\p{L}\p{N}]/u.test(s);
function candidate(text:string) {
  const target:string[] = [], bonuses:number[] = [], spans:{start:number;end:number}[] = [];
  const breaks:boolean[] = [];
  let previous = "", count = 0;
  for (const {segment,index} of segmenter.segment(text)) {
    if (++count > rules.size) break;
    const bonus = !previous ? rules.first : !/[\p{L}\p{N}]/u.test(previous) ? rules.boundary :
      /\p{Ll}/u.test(previous) && /\p{Lu}/u.test(segment) ? rules.camel : 0;
    units(normalize(segment)).forEach((unit,i) => {
      target.push(unit); bonuses.push(i ? 0 : bonus); spans.push({start:index,end:index+segment.length});
      breaks.push(!alphanumeric(unit) && !(unit === "-" && alphanumeric(previous)));
    });
    previous = segment;
  }
  return {target,bonuses,breaks,spans,text:normalize(text)};
}
function match(word:string, c:ReturnType<typeof candidate>, positions:boolean) {
  const wanted = units(normalize(word));
  if (!wanted.length || wanted.length > rules.limit) return null;
  const linked = wanted.map((u,i)=>i > 0 && alphanumeric(wanted[i-1]) && alphanumeric(u));
  const m = matchUnits(wanted,c.target,c.bonuses,c.breaks,linked,positions);
  return m && (m.score >= wanted.length*rules.threshold || c.text.includes(wanted.join(""))) ? m : null;
}
export function addressScore(query:string,title:string,url:string) {
  const terms = words(query);
  if (!terms.length) return 0;
  const fields = [candidate(title),candidate(url)];
  let total = 0;
  for (const w of terms) {
    const scores = fields.flatMap(c=>{ const m=match(w,c,false); return m ? [m.score] : []; });
    if (!scores.length) return null;
    total += Math.max(...scores);
  }
  return total;
}
export function matchParts(text:string, query:string) {
  const c = candidate(text), hits = new Set<number>();
  for (const word of words(query)) {
    const wanted = units(normalize(word));
    // As on macOS, highlight the first literal occurrence when available.
    const literal = c.target.findIndex((unit,i)=>unit===wanted[0] && wanted.every((x,j)=>x===c.target[i+j]));
    const indices = literal >= 0 ? wanted.map((_,i)=>literal+i) : match(word,c,true)?.indices ?? [];
    for (const i of indices) for (let j=c.spans[i].start;j<c.spans[i].end;j++) hits.add(j);
  }
  const parts:{text:string;hit:boolean}[] = [];
  for (const {segment,index} of segmenter.segment(text)) {
    const hit = hits.has(index), last = parts.at(-1);
    if (last?.hit === hit) last.text += segment; else parts.push({text:segment,hit});
  }
  return parts;
}
