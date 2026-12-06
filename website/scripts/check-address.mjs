import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const site=fileURLToPath(new URL('../',import.meta.url)), core=path.join(site,'../Sources/BrowseCore');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bend-address-'));
const server=await createServer({root:site,server:{middlewareMode:true,hmr:false,watch:null}});
try {
  const {addressModel,classify}=await server.ssrLoadModule('/src/bend/address.ts');
  const exe=path.join(tmp,'oracle');
  execFileSync('swiftc',['-target',`${os.arch()==='arm64'?'arm64':'x86_64'}-apple-macosx26.0`,
    ...fs.readdirSync(core).filter(f=>f.endsWith('.swift')).map(f=>path.join(core,f)),path.join(site,'scripts/address-oracle.swift'),'-o',exe]);
  const history=[{url:'https://github.com/engine/jit',title:'JIT engine'},{url:'https://www.chess.com/play',title:'Play chess'},
    {url:'https://news.ycombinator.com/',title:'Hacker News'},{url:'https://atlas.example/ridge',title:'Ridge survey'}];
  const queries=['','   ',' a ','Ridge survey','rsv','unknown words','news','news.','news.y','news.com','news.ycombinator.com',
    'github/jit','chess','chess.com','https://www.chess.com','chess.co','chess.com:443/path','https://nnn.y',
    '例子.中国','example.CoM./p','localhost','blah.localhost:123/p','localhost/?q=https://example.com','127.0.0.2:123/a',
    '192.168.0.1','::1','[::1]:123/p','2001:db8::1','256.1.2.3','invalid..com','site.com:65536','example.org:',
    'file:///etc/passwd','javascript://alert(1)','bend://unknown','browse://history','bend://start','bend://','start',"What\x27s New",'history',
    'a+b & c/?#','https://swift.org','https://example.org/a%20b','  https://example.org/p  ','https://user:pass@example.org/'];
  const cases=[[],history].flatMap(visits=>queries.flatMap(query=>[false,true].map(autofill=>({visits,query,autofill}))));
  const expected=JSON.parse(execFileSync(exe,{input:JSON.stringify(cases),maxBuffer:8*1024*1024}));
  const errors=[];
  cases.forEach(({query,visits,autofill},i)=>{
    const intent=classify(query), m=addressModel(query,visits,autofill);
    const row=m.rows[m.selected];
    const actual={intent:intent?(intent.visit?'visit':intent.direct?'direct-search':'search'):null,directURL:intent?.url??null,
      destination:row?.url??intent?.url??null,completion:m.completion,selected:m.selected,rows:m.rows.map(r=>[r.title,r.detail,r.url])};
    for(const [k,v] of Object.entries(actual)) if(JSON.stringify(v)!==JSON.stringify(expected[i][k]??null))
      errors.push({query,history:visits.length,autofill,k,got:v,want:expected[i][k]??null});
  });
  assert.equal(errors.length,0,JSON.stringify(errors.slice(0,18),null,2));
  console.log(`${cases.length} address cases matched compiled BrowseCore: intent, ordered rows, completion, selection and Enter destination.`);
} finally {await server.close();fs.rmSync(tmp,{recursive:true,force:true});}
