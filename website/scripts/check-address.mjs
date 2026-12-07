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
  const {visitLimit,choiceLimit}=await server.ssrLoadModule('/src/bend/generated/history-policy.ts');
  const entry=(id,date)=>({url:`https://visits.example/${id}`,title:`Visit ${id}`,date});
  const seeded=Array.from({length:visitLimit},(_,i)=>entry(`seed-${i}`,2*(visitLimit-i)));
  const replays=[
    {seed:[],events:[entry('first',100),entry('older',10),entry('middle',75),entry('tied',75)]},
    {seed:seeded,events:[entry('middle',visitLimit),entry('too-old',1),entry('tie-at-cutoff',4),entry('newest',2*visitLimit+1)]},
  ];
  const states=JSON.parse(execFileSync(exe,['visit-order'],{input:JSON.stringify(replays),maxBuffer:16*1024*1024}));
  for(const [i,{seed,events}] of replays.entries()){
    let state={visits:seed,choices:[]};
    for(const [j,e] of events.entries()){
      state=recordVisit(state,e.url,e.title,e.date);
      assert.deepEqual(state.visits,states[i][j],`Ordered survivors after ${e.title}`);
      if(seed.length)assert.equal(state.visits.length,visitLimit);
    }
  }
  console.log(`Matched every ordered visit after ${replays[0].events.length} empty-history steps and ${replays[1].events.length} insertions at capacity (${visitLimit} survivors each).`);
  {
    const url='https://choices.example/page';
    const seed=Array.from({length:choiceLimit},(_,i)=>({url,query:`seed-${i}`,date:2*(choiceLimit-i),weight:1+i%3}));
    const event=(query,date)=>({kind:'choice',url,query,date});
    const events=[event(seed[3].query,seed[1].date),event('backdated',5),event('tie-at-cutoff',4),
      event('older-than-all',1),event('tied-near-top',seed[1].date),event('tied-near-top',seed[0].date+1)];
    const fixture=path.join(tmp,'choice-retention.json');
    fs.writeFileSync(fixture,JSON.stringify({seed,events}));
    const states=JSON.parse(execFileSync(exe,['choice-retention',fixture],{maxBuffer:4*1024*1024}));
    let state={visits:[{url,title:'Page',date:0}],choices:seed};
    for(const [i,e] of events.entries()){
      state=recordChoice(state,e.url,e.query,e.date);
      assert.deepEqual(state.choices,states[i],`Ordered learned choices after ${e.query}`);
      assert.equal(state.choices.length,choiceLimit);
    }
    console.log(`Matched all ${choiceLimit} ordered choices (URL, query, date and weight) after each of ${events.length} capacity events.`);
  }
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
  // Regressions from native HistoryTests. Reverse visit order independently of
  // match quality; the full list, scores and the actual Enter target must agree.
  const hash='84a19ce4e02faa73bc649f38ad758f2d06408b61';
  const suites=[
    [['github/jit','gh/jit','gh/jit-l','GITHUB/JIT','https://github/jit','gh/jit compiler','github/zzzz','tij/buhtig'],
     ['https://github.com/1st1/jit','https://github.com/1st1/jit-lat','https://github.com/another/project/just-in-time']],
    [['news.y/p','news.y/post','http://news.y/post','https://news.y/post','news.y','news.ycombinator.com'],
     ['https://news.ycombinator.com/','https://news.ycombinator.com/post','https://news.ycombinator.com/p/other','http://news.ycombinator.com/post']],
    [['site/café','site/a/b','site/other','site/a%2Fb'],['https://www.site.com/caf%C3%A9','https://site.com/a%2Fb','https://site.com/a/b?other']],
    [['84a19ce','commit/84a1','8acf73bc','commit 84a19ce','84a19ce4','CE4E02FA','repo/commit/84a19ce4','repo ce4e02fa'],['https://git.example/repo/commit/'+hash]],
    [['jit','JITkhOd','jitkhodv','motherboard jitkhodv','motherboard qlbi'],['https://www.google.com/search?q=best+motherboard#eVpDQlBibVVhQTAzFia1JITkhOdV']],
    [['10.23','10.23.','10.23/foo','https://10.23','10.256','10.23 notes'],['https://example.com/10.23','https://10.23.4.1/','https://10.23.4.1/foo']],
  ];
  for(const [queries,urls] of suites)for(const order of [urls,[...urls].reverse()])for(const query of queries)for(const autofill of [true,false]){
    cases.push({query,autofill,visits:order.map(url=>({url,title:url.includes('github')?'Compiler':url})),now:start});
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
    for(const hit of rankedHits(state,query,now)) {
      const {usage:native,tier,fuzzy}=expected[i].scores[hit.url];
      assert.deepEqual([hit.tier,hit.fuzzy],[tier,fuzzy],`${query}: ${hit.url}`);
      assert(Math.abs(hit.usage-native)<=Math.max(1e-20,Math.abs(native)*1e-12),`usage ${hit.url}: ${hit.usage} != ${native}`);
    }
    for(const [k,v] of Object.entries(actual)) if(JSON.stringify(v)!==JSON.stringify(expected[i][k]??null))
      errors.push({query,history:visits.length,autofill,k,got:v,want:expected[i][k]??null});
  });
  assert.equal(errors.length,0,JSON.stringify(errors.slice(0,18),null,2));
  console.log(`${cases.length} address cases matched compiled BrowseCore: intent, ordered rows, completion, selection and Enter destination.`);
} finally {await server.close();fs.rmSync(tmp,{recursive:true,force:true});}
