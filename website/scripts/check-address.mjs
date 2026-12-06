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
  const {addressModel,classify,rankedHits}=await server.ssrLoadModule('/src/bend/address.ts');
  const {emptyHistory,recordVisit,recordChoice}=await server.ssrLoadModule('/src/bend/history.ts');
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
  const start=1800000000,A='https://alpha-one.org/',B='https://alpha-two.org/';
  const sequence=[
    {kind:'visit',url:A,title:'One',date:start},{kind:'visit',url:B,title:'Two',date:start+1},
    {kind:'visit',url:A,title:'One',date:start+65},{kind:'visit',url:A,title:'One',date:start+100},
    {kind:'visit',url:A,title:'One',date:start+102}, // coalesced with previous
    {kind:'choice',url:B,query:'  ÁlP  ',date:start+104},{kind:'choice',url:B,query:'alp',date:start+105},
  ];
  for(let n=1;n<=sequence.length;n++) for(const age of [0,30,1000]) for(const query of ['','al','alp','alpha']) {
    cases.push({query,visits:[],autofill:true,events:sequence.slice(0,n),now:start+110+age*86400});
  }
  const expected=JSON.parse(execFileSync(exe,{input:JSON.stringify(cases),maxBuffer:8*1024*1024}));
  const errors=[];
  cases.forEach(({query,visits,autofill,now=start,events},i)=>{
    let state=emptyHistory();
    [...visits].reverse().forEach((v,i)=>state=recordVisit(state,v.url,v.title,now-visits.length+i));
    for(const e of events??[]) state=e.kind==='choice'?recordChoice(state,e.url,e.query,e.date):recordVisit(state,e.url,e.title,e.date);
    const intent=classify(query), m=addressModel(query,state,autofill,now);
    const row=m.rows[m.selected];
    const actual={intent:intent?(intent.visit?'visit':intent.direct?'direct-search':'search'):null,directURL:intent?.url??null,
      destination:row?.url??intent?.url??null,completion:m.completion,selected:m.selected,rows:m.rows.map(r=>[r.title,r.detail,r.url]),visitCount:state.visits.length};
    if(events) for(const hit of rankedHits(state,query,now)) {
      const native=expected[i].usage[hit.url];
      assert(Math.abs(hit.usage-native)<=Math.max(1e-20,Math.abs(native)*1e-12),`usage ${hit.url}: ${hit.usage} != ${native}`);
    }
    for(const [k,v] of Object.entries(actual)) if(JSON.stringify(v)!==JSON.stringify(expected[i][k]??null))
      errors.push({query,history:visits.length,autofill,k,got:v,want:expected[i][k]??null});
  });
  assert.equal(errors.length,0,JSON.stringify(errors.slice(0,18),null,2));
  console.log(`${cases.length} address cases matched compiled BrowseCore: intent, ordered rows, completion, selection and Enter destination.`);
  if(process.argv.includes('--audit')) {
    // Diagnostic probes drawn from HistoryTests, not part of the passing parity count.
    const probes = [
      ['github/jit',['https://github.com/1st1/jit-lat','https://github.com/1st1/jit']],
      ['84a19ce',['https://git.example/repo/commit/84a19ce4e02faa73bc649f38ad758f2d06408b61']],
      ['10.23',['https://example.com/10.23','https://10.23.4.1/']],
    ].map(([query,urls])=>({query,visits:urls.map(url=>({url,title:url})),autofill:true,now:start}));
    const native=JSON.parse(execFileSync(exe,{input:JSON.stringify(probes)}));
    for(const [i,p] of probes.entries()) {
      const h=[...p.visits].reverse().reduce((state,v,j)=>recordVisit(state,v.url,v.title,start-p.visits.length+j),emptyHistory());
      const model=addressModel(p.query,h,true,start);
      console.log(JSON.stringify({query:p.query,swift:native[i].rows.map(r=>r[2]),web:model.rows.map(r=>r.url)}));
    }
  }
} finally {await server.close();fs.rmSync(tmp,{recursive:true,force:true});}
