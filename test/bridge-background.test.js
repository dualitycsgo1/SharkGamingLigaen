import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const code=readFileSync(new URL('../extension/background.js',import.meta.url),'utf8');
const payload={room:'selected-room',game:1,data:{bluePickLocks:[true,false,false,false,false],draftClock:{side:'blue',action:'pick',slot:1,remaining:27}}};
function fixture({storageDelay=0,configDelay=0,jsonDelay=0,room='selected-room'}={}){
 let clock=1000,handler;const requests=[],updates=[];
 const context=vm.createContext({URL,Date,performance:{now:()=>clock},AbortSignal:{timeout:ms=>({timeout:ms})},
  chrome:{runtime:{onMessage:{addListener:fn=>{handler=fn;}}},storage:{local:{
   async get(){clock+=storageDelay;return {server:'http://controller.example',key:'test-bridge-key',room:'selected-room',game:1,enabled:true};},
   async set(value){updates.push(value);}
  }}},
  fetch:async(url,options)=>{
   requests.push({url,options});
   if(url.endsWith('/api/bridge-config')){clock+=configDelay;return {ok:true,json:async()=>{clock+=jsonDelay;return {room,game:1};}};}
   return {ok:true};
  }
 });
 vm.runInContext(code,context);
 return {requests,updates,send:()=>new Promise(resolve=>{
  assert.equal(handler({type:'draft',payload},{tab:{id:1},url:'https://drafter.lol/draft/selected-room?game=1'},resolve),true);
 })};
}

test('A slow config/storage round trip discards the entire stale draft before POST',async()=>{
 for(const delay of [{configDelay:5000},{storageDelay:2000,configDelay:2500,jsonDelay:501},{jsonDelay:5001}]){
  const client=fixture(delay),result=await client.send();
  assert.equal(result.ignored,true);assert.equal(result.stale,true);
  assert.equal(client.requests.length,1);assert.ok(client.requests[0].url.endsWith('/api/bridge-config'));
  assert.equal(client.updates.at(-1).status,'Afventer friske draft-data');
  assert.equal(client.updates.some(update=>'lastSent'in update),false);
 }
});

test('Fresh draft payload keeps its observed values and POST gets only the remaining five-second budget',async()=>{
 const client=fixture({storageDelay:200,configDelay:1300,jsonDelay:100}),result=await client.send();
 assert.equal(result.ok,true);assert.equal(client.requests.length,2);
 const request=client.requests[1];assert.ok(request.url.endsWith('/api/bridge'));
 assert.deepEqual(JSON.parse(request.options.body),payload);
 assert.equal(request.options.signal.timeout,3400);
 assert.equal(client.updates.at(-1).status,'Forbundet');
});

test('Draft room filtering still rejects a sample after the selected server room changes',async()=>{
 const client=fixture({room:'new-room'}),result=await client.send();
 assert.equal(result.ignored,true);assert.equal(client.requests.length,1);assert.equal(client.updates.length,0);
});
