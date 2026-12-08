// Lower the scalar/array operations of FuzzyMatch.matchUnits. Foundation string
// folding and conversion back to DOM strings belong at the platform boundary.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const source = fs.readFileSync(new URL('../../Sources/BrowseCore/FuzzyMatch.swift',import.meta.url),'utf8');
function capture(re) {
  const m = source.match(re); assert(m, `Unsupported Swift search declaration: ${re}`); return m.slice(1);
}
const [body] = capture(/private static func matchUnits<[^\n]+\n\s*positions: Bool\) -> \(score: Int, ranges: \[NSRange\]\)\? \{\n([\s\S]*?)\n    \}/);
const [limit] = capture(/word\.pattern\.count <= (\d+)/), [size] = capture(/text\.prefix\((\d+)\)/);
const [threshold] = capture(/normalize\(word\)\.count \* (\d+)/);
const [,qualified] = capture(/if value (>=) pattern.count \* (\d+)/); assert.equal(qualified,threshold);
const [first,boundary,camel] = capture(/units.isEmpty \? (\d+) : \(!previousIsAlphanumeric \? (\d+) : 0\)\s+bonuses.append\(uppercase && previousIsLowercase \? (\d+) : boundary\)/);
function lower(line) {
  let s = line.slice(8);
  if(s.trimStart().startsWith('//')) return s;
  s = s.replace(/Array\(repeating: ([\w-]+), count: ([\w. *]+)\)/g,'new Array<number>($2).fill($1)')
    .replace(/for (\w+) in (\w+) where (.+) \{/,'for (const $1 of $2) if ($3) {')
    .replace(/for (\w+) in (\w+)\.indices\.reversed\(\) \{/,'for (let $1 = $2.length - 1; $1 >= 0; $1--) {')
    .replace(/for (\w+) in (\w+)\.indices \{/,'for (let $1 = 0; $1 < $2.length; $1++) {')
    .replace(/guard let (\w+) = (\w+)\.max\(\) else \{ return nil \}/,'if (!$2.length) return null; const $1 = max(...$2);')
    .replace(/guard (.+) else \{ (.+) \}/,'if (!($1)) { $2 }')
    .replace(/if positions, var column = previous.firstIndex\(of: score\) \{/,'if (positions) { let column = previous.indexOf(score);')
    .replace(/if (?!\()(.+?) \{/g,(_,cond)=>`if (${cond.replace(', ',' && ')}) {`)
    .replace('Int.min','Number.MIN_SAFE_INTEGER').replace(/Int\(([^)]+)\)/g,'$1')
    .replace(/\b(max|min)\(/g,'Math.$1(').replace(/\.count\b/g,'.length').replace(/!(\w+)\.isEmpty/g,'$1.length')
    .replace(/\bvar /g,'let ').replace('ranges: [NSRange]','ranges: number[]').replace('.append(','.push(')
    .replace('candidate.sourceRanges[column]','column').replace('candidate.bonuses','bonuses').replace('candidate.breaks','breaks')
    .replace('return (score, ranges.reversed())','return {score, indices:ranges.reverse()}').replace('return nil','return null').replace(/ == /g,' === ');
  return s;
}
const generated = `// Generated from BrowseCore/FuzzyMatch.swift by npm run search:generate.\nexport const searchRules = {limit:${limit}, size:${size}, threshold:${threshold}, first:${first}, boundary:${boundary}, camel:${camel}};\nexport function matchUnits(wanted: string[], target: string[], bonuses: number[], breaks: boolean[], linked: boolean[], positions: boolean) {\n${body.split('\n').map(lower).map(s=>'  '+s).join('\n')}\n}\n`;
const output = new URL('../src/bend/generated/fuzzy.ts',import.meta.url);
if (process.argv.includes('--check')) assert.equal(fs.readFileSync(output,'utf8'),generated,'Run npm run search:generate');
else fs.writeFileSync(output,generated);
