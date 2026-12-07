import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {createServer} from 'node:http';
import {fetchLiveClientData,createLiveClientStatsGetter} from '../lib/live-client-stats.js';
import {createLolBridge} from '../lib/lol-http.js';

const source=()=>({gameData:{gameTime:1350.5,mapName:'Map11'},activePlayer:{privateField:'excluded'},events:{Events:[{EventName:'ChampionKill'}]},allPlayers:[{
 riotId:'Player#EUW',riotIdGameName:'Player',riotIdTagLine:'EUW',summonerName:'Player#EUW',championName:'Ahri',team:'ORDER',
 scores:{kills:7,deaths:2,assists:9,creepScore:153,wardScore:4,extra:'excluded'},items:[{itemID:1001,slot:0,count:1,displayName:'Boots',rawDescription:'excluded'}],extra:'excluded'
}]});

function transport({status=200,headers={},body=JSON.stringify(source()),error,stall=false,timeoutEvent=false}={}){
 const calls=[];
 const request=(url,options,callback)=>{
  const req=new EventEmitter();req.destroy=()=>{req.destroyed=true;};
  calls.push({url:url.href,options,req});
  req.end=()=>queueMicrotask(()=>{
   if(error){req.emit('error',Error(error));return;}
   if(timeoutEvent){req.emit('timeout');return;}
   if(stall)return;
   const res=new PassThrough();res.statusCode=status;res.headers=headers;callback(res);res.end(body);
  });
  return req;
 };
 return {request,calls};
}

test('Actual Riot scores and identities are preserved in a stripped payload',async()=>{
 const read=createLiveClientStatsGetter({fetchData:async()=>source(),now:()=>12345});
 assert.deepEqual(await read(),{schema:1,gameTime:1350.5,receivedAt:12345,players:[{
  riotId:'Player#EUW',riotIdGameName:'Player',riotIdTagLine:'EUW',summonerName:'Player#EUW',championName:'Ahri',team:'ORDER',
  scores:{kills:7,deaths:2,assists:9,creepScore:153,wardScore:4},items:[{itemID:1001,slot:0,count:1},null,null,null,null,null,null]
 }]});
});

test('Inventory preserves slot order, stacks and the trinket while stripping item metadata',async()=>{
 const data=source();data.allPlayers[0].items=[
  {itemID:3340,slot:6,count:0,displayName:'Ward',canUse:true,price:0},
  {itemID:2003,slot:2,count:3,rawDescription:'excluded',icon:'https://untrusted.example/item.png'},
  {itemID:1001,slot:0,count:1}
 ];
 const result=(await createLiveClientStatsGetter({fetchData:async()=>data})()).players[0];
 assert.deepEqual(result.items,[{itemID:1001,slot:0,count:1},null,{itemID:2003,slot:2,count:3},null,null,null,{itemID:3340,slot:6,count:0}]);
 assert.doesNotMatch(JSON.stringify(result.items),/displayName|canUse|price|rawDescription|https:/);
 assert.equal(result.scores.creepScore,153);
});

test('Empty inventory is distinct from missing, malformed or duplicate inventory slots',async()=>{
 const data=source(),item={itemID:1001,slot:0,count:1};
 const read=items=>{data.allPlayers[0].items=items;return createLiveClientStatsGetter({fetchData:async()=>data})().then(value=>value.players[0]);};
 assert.deepEqual((await read([])).items,Array(7).fill(null));
 const invalid=[undefined,null,{},Array(8).fill(item),[null],[item,{...item,itemID:2003}],
  ...[-1,7,0.5,'0',null].map(slot=>[{...item,slot}]),
  ...[0,-1,1.5,'1001',Infinity,2147483648].map(itemID=>[{...item,itemID}]),
  ...[-1,1.5,'1',Infinity,65536,undefined].map(count=>[{...item,count}])];
 for(const items of invalid){const player=await read(items);assert.equal(player.items,null);assert.equal(player.scores.kills,7);}
});

test('Purchases, sales and replay inventory changes replace the full prior inventory after refresh',async()=>{
 let time=1000;const data=source();
 const read=createLiveClientStatsGetter({now:()=>time,fetchData:async()=>data});
 assert.equal((await read()).players[0].items[0].itemID,1001);
 time+=250;data.allPlayers[0].items=[{itemID:3006,slot:4,count:1},{itemID:3364,slot:6,count:1}];
 assert.deepEqual((await read()).players[0].items,[null,null,null,null,{itemID:3006,slot:4,count:1},null,{itemID:3364,slot:6,count:1}]);
 time+=250;data.allPlayers[0].items=[];
 assert.deepEqual((await read()).players[0].items,Array(7).fill(null));
 time+=250;data.gameData.gameTime=200;data.allPlayers[0].items=[{itemID:2003,slot:1,count:2}];
 assert.equal((await read()).players[0].items[1].itemID,2003);
});

test('Only nonnegative integer stats are usable, and missing stats remain null',async()=>{
 const data=source();data.allPlayers[0].scores={kills:'7',deaths:-1,assists:NaN,creepScore:Infinity,wardScore:1.5};
 const read=createLiveClientStatsGetter({fetchData:async()=>data});
 assert.deepEqual((await read()).players[0].scores,{kills:null,deaths:null,assists:null,creepScore:null,wardScore:null});
 const zeros=source();zeros.allPlayers[0].scores={kills:0};
 assert.deepEqual((await createLiveClientStatsGetter({fetchData:async()=>zeros})()).players[0].scores,{kills:0,deaths:null,assists:null,creepScore:null,wardScore:null});
});

test('Neeko disguise identity matches the addon while raw skin data remains private',async()=>{
 const data=source();data.allPlayers[0].championName='Garen';data.allPlayers[0].rawSkinName='game_character_skin_displayname_Neeko_0';
 const [player]=(await createLiveClientStatsGetter({fetchData:async()=>data})()).players;
 assert.equal(player.championName,'Neeko');assert.equal(player.riotId,'Player#EUW');assert.equal(player.scores.creepScore,153);assert.equal('rawSkinName' in player,false);
 data.allPlayers[0].rawSkinName='game_character_skin_displayname_Garen_0';
 assert.equal((await createLiveClientStatsGetter({fetchData:async()=>data})()).players[0].championName,'Garen');
});

test('Invalid game times, rosters and player identities fail instead of becoming valid data',async()=>{
 const invalid=[null,{},...[undefined,null,'15',NaN,Infinity,-1].map(gameTime=>({...source(),gameData:{gameTime}})),
  {...source(),allPlayers:{}},{...source(),allPlayers:Array(11).fill(source().allPlayers[0])},
  {...source(),allPlayers:[null]},{...source(),allPlayers:[{...source().allPlayers[0],team:'UNKNOWN'}]},
  {...source(),allPlayers:[{team:'ORDER',riotId:'a'.repeat(201)}]}];
 for(const data of invalid)await assert.rejects(createLiveClientStatsGetter({fetchData:async()=>data})(),/Invalid|Missing/);
 const ten={...source(),allPlayers:Array(10).fill(source().allPlayers[0])};
 assert.equal((await createLiveClientStatsGetter({fetchData:async()=>ten})()).players.length,10);
});

test('Concurrent reads share one request and successful data expires after 250ms',async()=>{
 let time=1000,calls=0,release;
 const read=createLiveClientStatsGetter({now:()=>time,fetchData:()=>{calls++;return new Promise(resolve=>{release=resolve;});}});
 const a=read(),b=read();await Promise.resolve();assert.equal(calls,1);release(source());
 assert.deepEqual(await a,await b);
 time=1249;await read();assert.equal(calls,1);
 time=1250;const refreshed=read();await Promise.resolve();assert.equal(calls,2);release(source());await refreshed;
});

test('A failed or invalid refresh never returns stale data and is retried immediately',async()=>{
 let time=1000,calls=0,mode='ok';
 const read=createLiveClientStatsGetter({now:()=>time,fetchData:async()=>{calls++;if(mode==='error')throw Error('offline');return mode==='invalid'?{}:source();}});
 await read();time=1300;mode='error';await assert.rejects(read(),/offline/);
 await assert.rejects(read(),/offline/);assert.equal(calls,3);
 mode='invalid';await assert.rejects(read(),/Invalid/);mode='ok';assert.equal((await read()).players[0].scores.creepScore,153);assert.equal(calls,5);
});

test('Transport is confined to the fixed self-signed loopback endpoint',async()=>{
 const fake=transport();
 assert.equal((await fetchLiveClientData({request:fake.request,url:'https://example.com/'})).allPlayers[0].scores.kills,7);
 assert.equal(fake.calls.length,1);assert.equal(fake.calls[0].url,'https://127.0.0.1:2999/liveclientdata/allgamedata');
 assert.equal(fake.calls[0].options.rejectUnauthorized,false);assert.equal(fake.calls[0].options.method,'GET');assert.equal(fake.calls[0].options.timeout,1000);
 const redirect=transport({status:302,headers:{location:'https://example.com/'}});
 await assert.rejects(fetchLiveClientData({request:redirect.request}),/unavailable/);assert.equal(redirect.calls.length,1);
});

test('Transport rejects oversized declared and streamed bodies and invalid JSON',async()=>{
 for(const options of [{headers:{'content-length':String(2*1024*1024+1)}},{body:Buffer.alloc(2*1024*1024+1)}]){
  const fake=transport(options);await assert.rejects(fetchLiveClientData({request:fake.request}),/too large/);assert.equal(fake.calls[0].req.destroyed,true);
 }
 await assert.rejects(fetchLiveClientData({request:transport({body:'not json'}).request}),/invalid JSON/);
});

test('Transport errors, idle timeout and a hard one-second deadline reject',async()=>{
 await assert.rejects(fetchLiveClientData({request:transport({error:'ECONNREFUSED'}).request}),/unavailable/);
 await assert.rejects(fetchLiveClientData({request:()=>{throw Error('failed');}}),/unavailable/);
 const idle=transport({timeoutEvent:true});await assert.rejects(fetchLiveClientData({request:idle.request}),/timed out/);assert.equal(idle.calls[0].req.destroyed,true);
 const stalled=transport({stall:true});await assert.rejects(fetchLiveClientData({request:stalled.request}),/timed out/);assert.equal(stalled.calls[0].req.destroyed,true);
});

async function route(bridge,{address='127.0.0.1',origin,host='localhost:3000',path='/api/lol/player-stats',method='GET',headers={}}={}){
 const req=new EventEmitter();req.method=method;req.headers={host,...(origin?{origin}:{}),...headers};req.socket={remoteAddress:address};
 const result={headers:{}};const res={setHeader:(key,value)=>{result.headers[key]=value;}};
 result.handled=await bridge.route(req,res,new URL(path,'http://localhost:3000'),null,(_res,status,data)=>{result.status=status;result.data=data;});return result;
}

test('Player-stat route permits loopback and existing LHM origins only',async()=>{
 let reads=0;const payload={schema:1,gameTime:10,players:[],receivedAt:1000};
 const bridge=createLolBridge({getState:()=>({}),readStats:async()=>{reads++;return payload;}});
 try{
  for(const address of ['127.0.0.1','127.2.3.4','::1','::ffff:127.0.0.1'])assert.equal((await route(bridge,{address})).status,200);
  for(const address of ['192.168.1.2','10.0.0.1','::ffff:192.168.1.2','2001:db8::1',undefined]){
   const before=reads;assert.equal((await route(bridge,{address:address??''})).status,403);assert.equal(reads,before);
  }
  for(const origin of ['http://localhost:1349','http://127.0.0.1:1349']){
   const result=await route(bridge,{origin});assert.equal(result.status,200);assert.deepEqual(result.data,payload);assert.equal(result.headers['Access-Control-Allow-Origin'],origin);assert.equal(result.headers.Vary,'Origin');assert.equal(result.headers['Cache-Control'],'no-store');
  }
  assert.equal((await route(bridge,{origin:'http://localhost:3000'})).status,200);
  for(const origin of ['https://evil.example','http://localhost:13490','null','not a URL']){
   const before=reads;assert.equal((await route(bridge,{origin})).status,403);assert.equal(reads,before);
  }
  for(const header of ['forwarded','x-forwarded-for','x-real-ip'])for(const value of ['203.0.113.12','127.0.0.1','']){
   const before=reads;assert.equal((await route(bridge,{headers:{[header]:value}})).status,403);assert.equal(reads,before);
  }
  assert.equal((await route(bridge,{method:'POST'})).status,404);
  const metadata=await route(bridge,{path:'/api/lol/state',address:'192.168.1.2'});assert.equal(metadata.status,200);assert.equal(metadata.data.context,null);assert.equal('players' in metadata.data,false);
  assert.equal((await route(bridge,{path:'/api/lol/state',headers:{'x-forwarded-for':'203.0.113.12'}})).status,200);
 }finally{bridge.close();}
});

test('HTTP proxy returns filtered data or 503 without leaking errors or stale stats',async()=>{
 let fail=false;const bridge=createLolBridge({getState:()=>({}),readStats:createLiveClientStatsGetter({now:()=>Date.now()+1000,fetchData:async()=>{if(fail)throw Error('private upstream details');return source();}})});
 const server=createServer((req,res)=>{bridge.route(req,res,new URL(req.url,'http://localhost'),null,(target,status,data)=>{target.writeHead(status,{'Content-Type':'application/json'});target.end(JSON.stringify(data));});});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url=`http://127.0.0.1:${server.address().port}/api/lol/player-stats`;
 try{
  let response=await fetch(url,{headers:{Origin:'http://localhost:1349'}});assert.equal(response.status,200);assert.equal((await response.json()).players[0].scores.creepScore,153);
  fail=true;await new Promise(resolve=>setTimeout(resolve,260));
  response=await fetch(url,{headers:{Origin:'http://localhost:1349'}});assert.equal(response.status,503);assert.equal(response.headers.get('cache-control'),'no-store');assert.deepEqual(await response.json(),{error:'LoL-spillerstatistik er ikke tilgængelig'});
  response=await fetch(url,{headers:{Origin:'https://evil.example'}});assert.equal(response.status,403);
  response=await fetch(url,{headers:{Origin:'http://localhost:1349','X-Forwarded-For':'203.0.113.12',Forwarded:'for=203.0.113.12;proto=https'}});assert.equal(response.status,403);
 }finally{bridge.close();await new Promise(resolve=>server.close(resolve));}
});
