// Run the same open-ended queries against the DOM adapter and the native matcher.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const dir = fs.mkdtempSync(path.join(os.tmpdir(),"bend-fuzzy-"));
const site = fileURLToPath(new URL("../",import.meta.url));
const server = await createServer({root:site,server:{middlewareMode:true,hmr:false,watch:null}});
try {
  const { addressScore, matchParts } = await server.ssrLoadModule("/src/bend/searchMatch.ts");
  const texts = ["Ridge survey", "résumé", "cafe\u0301", "src/HTTPServer.swift", "😀📁/Résumé",
     "Straße", "Atlas Atlas", "alphabet/soup", "Private Jet /jit-lat", "jit", "a".repeat(140),
     "Listen to Kid Krow - Album by Conan Gray | Spotify", "tbla-sidal", "t--idal", "ca fé; cax-fé"];
   const queries = ["ri","rsv","resume","café","hts","straSSe","📁r","a","alpha soup","jit","tidal","zzz","a".repeat(129)];
  const cases = texts.flatMap(title => queries.map(q=>({q,title,url:"https://example.org/projects/atlas"})));
  const main = path.join(dir,"main.swift"), exe = path.join(dir,"oracle");
  fs.writeFileSync(main,`import Foundation
struct Row: Decodable { let q, title, url: String }
struct Result: Encodable { let score: Int?; let hits: [Int] }
let rows = try JSONDecoder().decode([Row].self, from: FileHandle.standardInput.readDataToEndOfFile())
let results = rows.map { row in
    let words = row.q.split(whereSeparator: \\.isWhitespace).map { FuzzyMatch.Word(String($0)) }
    return Result(score: FuzzyMatch.score(words: words, title: .init(row.title), url: .init(row.url)),
        hits: Array(Set(FuzzyMatch.ranges(row.q, in: row.title).flatMap { Array($0.location..<NSMaxRange($0)) })).sorted())
}
FileHandle.standardOutput.write(try JSONEncoder().encode(results))
`);
  execFileSync("swiftc",[path.join(site,"../Sources/BrowseCore/FuzzyMatch.swift"),main,"-o",exe]);
  const expected = JSON.parse(execFileSync(exe,{input:JSON.stringify(cases)}));
  cases.forEach(({q,title,url},i)=>{
    const parts = matchParts(title,q);
    let offset = 0;
    const hits = parts.flatMap(p=>{
      const start = offset; offset += p.text.length;
      return p.hit ? Array.from({length:p.text.length},(_,j)=>start+j) : [];
    });
    assert.equal(parts.map(p=>p.text).join(""),title);
    assert.equal(addressScore(q,title,url),expected[i].score ?? null,JSON.stringify(cases[i]));
    assert.deepEqual(hits,expected[i].hits,JSON.stringify(cases[i]));
  });
  console.log(`${cases.length} address scores and UTF-16 highlights matched compiled Swift.`);
} finally {
  await server.close(); fs.rmSync(dir,{recursive:true,force:true});
}
