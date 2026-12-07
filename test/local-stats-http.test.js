import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
import {createLocalStatsHandler,createLocalStatsServer} from '../lib/local-stats-http.js';
import {createLiveClientStatsGetter} from '../lib/live-client-stats.js';
import {statsPort,startStatsServer} from '../scripts/stats-server.mjs';

const source=()=>({gameData:{gameTime:300},allPlayers:[{riotId:'Player#EUW',championName:'Ahri',team:'ORDER',scores:{kills:2,deaths:1,assists:3,creepScore:42},items:[{itemID:1001,slot:0,count:1,private:'excluded'}]}],activePlayer:{private:'excluded'}});
async function fixture(fn,readStats=createLiveClientStatsGetter({fetchData:async()=>source()})){
 const server=createLocalStatsServer({readStats});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{await fn({server,origin:`http://127.0.0.1:${server.address().port}`,port:server.address().port});}
 finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});}
}
const cli=args=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,['scripts/stats-server.mjs',...args],{cwd:new URL('..',import.meta.url),env:{...process.env,HOST:'0.0.0.0',PORT:'12345',DATA_DIR:'must-not-be-used'},stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='';child.stdout.on('data',data=>stdout+=data);child.stderr.on('data',data=>stderr+=data);child.on('error',reject);child.on('close',code=>resolve({code,stdout,stderr}));
});
const rawGet=(url,headers)=>new Promise((resolve,reject)=>{
 const req=request(url,{headers},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.end();
});

test('Standalone service returns only filtered live stats and safe health, without controller endpoints',()=>fixture(async({origin,server})=>{
 assert.equal(server.address().address,'127.0.0.1');
 const response=await fetch(origin+'/api/lol/player-stats',{headers:{Origin:'http://localhost:1349'}}),data=await response.json();
 assert.equal(response.status,200);assert.equal(response.headers.get('access-control-allow-origin'),'http://localhost:1349');assert.equal(response.headers.get('cache-control'),'no-store');
 assert.equal(data.schema,1);assert.equal(data.gameTime,300);assert.equal(data.players[0].scores.creepScore,42);assert.equal(data.players[0].scores.kills,2);assert.doesNotMatch(JSON.stringify(data),/private|activePlayer/);
 assert.deepEqual(data.players[0].items,[{itemID:1001,slot:0,count:1},null,null,null,null,null,null]);
 assert.deepEqual(await(await fetch(origin+'/health')).json(),{service:'shark-liga-statistik',status:'ok'});
 for(const path of ['/','/index.html','/.env','/api/state','/api/events','/api/auth/session','/api/lol/state','/api/lol/events','/api/lol/player-stats?url=https://example.com'])assert.equal((await fetch(origin+path)).status,404,path);
 assert.equal((await fetch(origin+'/api/lol/player-stats',{method:'POST',body:'{}'})).status,405);
}));

test('Only exact local LHM origins and the bound local Host are accepted, including preflight/PNA',()=>fixture(async({origin,port})=>{
 for(const hudOrigin of ['http://localhost:1349','http://127.0.0.1:1349']){
  const response=await fetch(origin+'/api/lol/player-stats',{headers:{Origin:hudOrigin,Host:`localhost:${port}`}});assert.equal(response.status,200);assert.equal(response.headers.get('access-control-allow-origin'),hudOrigin);
  const preflight=await fetch(origin+'/api/lol/player-stats',{method:'OPTIONS',headers:{Origin:hudOrigin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'Accept','Access-Control-Request-Private-Network':'true'}});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-private-network'),'true');assert.equal(preflight.headers.get('access-control-allow-methods'),'GET');assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
 }
 for(const badOrigin of [origin,'https://evil.example','http://localhost:13490','http://localhost:1349/','https://localhost:1349','null']){
  for(const method of ['GET','OPTIONS']){const response=await fetch(origin+'/api/lol/player-stats',{method,headers:{Origin:badOrigin,'Access-Control-Request-Method':'GET','Access-Control-Request-Private-Network':'true'}});assert.equal(response.status,403,badOrigin);assert.equal(response.headers.get('access-control-allow-origin'),null);assert.equal(response.headers.get('access-control-allow-private-network'),null);}
 }
 assert.equal(await rawGet(origin+'/health',{Host:`localhost:${port}`}),200);
 for(const host of [`evil.example:${port}`,`127.0.0.1:${port+1}`,`localhost.evil.example:${port}`,`127.1:${port}`])assert.equal(await rawGet(origin+'/health',{Host:host}),403,host);
 for(const headers of [{},{Origin:'http://localhost:1349','Access-Control-Request-Method':'POST'},{Origin:'http://localhost:1349','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'Authorization'}])assert.equal((await fetch(origin+'/api/lol/player-stats',{method:'OPTIONS',headers})).status,403);
 assert.equal((await fetch(origin+'/health',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
}));

test('Remote addresses and every forwarded-header variant are denied before reading League data',async()=>{
 let reads=0;const handler=createLocalStatsHandler({readStats:async()=>{reads++;return {};}});
 const call=async({address='127.0.0.1',port=3000,headers={}}={})=>{
  const result={headers:{}};const res={setHeader(key,value){result.headers[key]=value;},writeHead(status,headers){result.status=status;Object.assign(result.headers,headers);},end(body){result.body=JSON.parse(body);}};
  await handler({method:'GET',url:'/api/lol/player-stats',headers:{host:'127.0.0.1:'+port,...headers},socket:{remoteAddress:address,localPort:port}},res);return result;
 };
 for(const address of ['192.168.1.2','203.0.113.1','::ffff:192.168.1.2','2001:db8::1',''])assert.equal((await call({address})).status,403,address);
 for(const key of ['forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','x-forwarded-port','x-real-ip'])for(const value of ['','127.0.0.1'])assert.equal((await call({headers:{[key]:value}})).status,403,key);
 assert.equal(reads,0);assert.equal((await call()).status,200);assert.equal(reads,1);
 // HTTP clients omit :80 from Host, but no other listening port is implicit.
 for(const host of ['127.0.0.1','localhost']){
  assert.equal((await call({port:80,headers:{host}})).status,200);
  assert.equal((await call({port:3000,headers:{host}})).status,403);
 }
 assert.equal((await call({port:80,headers:{host:'evil.example'}})).status,403);
 assert.equal((await call({port:80,headers:{host:'localhost:3000'}})).status,403);
});

test('Unavailable League data returns a generic 503, health stays available and recovery reads fresh data',async()=>{
 let time=1000,available=true;
 const readStats=createLiveClientStatsGetter({now:()=>time,fetchData:async()=>{if(!available)throw Error('sensitive upstream detail');return source();}});
 await fixture(async({origin})=>{
  assert.equal((await fetch(origin+'/api/lol/player-stats')).status,200);
  available=false;time+=300;
  const failed=await fetch(origin+'/api/lol/player-stats');assert.equal(failed.status,503);assert.equal(failed.headers.get('cache-control'),'no-store');assert.deepEqual(await failed.json(),{error:'LoL-spillerstatistik er ikke tilgængelig'});
  assert.equal((await fetch(origin+'/health')).status,200);
  available=true;time+=300;assert.equal((await fetch(origin+'/api/lol/player-stats')).status,200);
 },readStats);
});

test('Stats CLI validates only an explicit port and reports a busy port instead of starting another controller',async()=>{
 assert.equal(statsPort([]),3000);assert.equal(statsPort(['--port','3001']),3001);assert.equal(statsPort(['--port=65535']),65535);
 for(const args of [['--port','0'],['--port','65536'],['--port','1.5'],['--port','-1'],['--port','1e3'],['--host','0.0.0.0'],['--port','3001','--host','0.0.0.0']])assert.throws(()=>statsPort(args),/Porten/);
 await assert.rejects(startStatsServer({port:0}),/Ugyldig/);
 const help=await cli(['--help']);assert.equal(help.code,0);assert.match(help.stdout,/127\.0\.0\.1:3000/);assert.match(help.stdout,/Ingen \.env/);
 const invalid=await cli(['--port','0']);assert.equal(invalid.code,1);assert.match(invalid.stderr,/Porten/);
 await fixture(async({origin,port})=>{const busy=await cli(['--port',String(port)]);assert.equal(busy.code,1);assert.match(busy.stderr,/er optaget/);assert.equal((await fetch(origin+'/health')).status,200);});
});
