import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectBridge,formatBridgeResult,mountRundown} from '../public/production-controls.js';
import {renderServerSettings} from '../public/server-settings.js';

const saved='Setup gemt. Kampen er klar i LHM-HUD’en. Draft: ';
function override(t,name,value){
 const original=Object.getOwnPropertyDescriptor(globalThis,name);
 Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
 t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else delete globalThis[name];});
}
function handshake(t){
 let now=0,id=0,handler,payload,removed=0;const timers=new Map();
 const origin='http://control.example:3000',window={postMessage(message,target){assert.equal(target,origin);payload=message;}};
 override(t,'window',window);override(t,'location',{origin});
 override(t,'addEventListener',(name,fn)=>{assert.equal(name,'message');handler=fn;});
 override(t,'removeEventListener',(name,fn)=>{assert.equal(name,'message');assert.equal(fn,handler);handler=null;removed++;});
 override(t,'setTimeout',(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id;});
 override(t,'clearTimeout',timer=>timers.delete(timer));
 return {
  advance(ms){now+=ms;for(const [key,timer]of timers)if(timer.at<=now){timers.delete(key);timer.fn();}},
  reply(data={ok:true}){assert.ok(handler);handler({source:window,origin,data:{type:'shark:configured',nonce:payload.nonce,...data}});},
  get listening(){return !!handler;},get removed(){return removed;},get pending(){return timers.size;}
 };
}
function rundown(post){
 const button={disabled:false,addEventListener(name,fn){assert.equal(name,'click');this.click=fn;}},messages=[];
 const root={innerHTML:'',ownerDocument:{createElement(){return {dataset:{},isConnected:true,innerHTML:''};}},querySelectorAll(){return [];},querySelector(selector){return selector==='#connect-bridge'?button:selector==='.production-summary'?{after(){}}:null;}};
 mountRundown({root,state:{setup:{team1:'Alpha',team2:'Bravo'},preview:{studio:{graphic:'draft'}}},channel:'studio',post,notice:message=>messages.push(message)});
 return {button,messages};
}

test('A selected server-worker is connected only after its connected status, without attempting an extension handshake',async()=>{
 for(const status of ['starting','opening','waiting','retrying','stopped','blocked','idle','unavailable',undefined,'connected']){
  let requests=0;
  const result=await connectBridge(async path=>{requests++;assert.equal(path,'/api/bridge-key');return {key:'test-key',workerEnabled:true,workerStatus:status};});
  assert.equal(requests,1);assert.equal(result.worker,true);assert.equal(result.ok,status==='connected');assert.equal(result.status,status||'waiting');
  const text=formatBridgeResult(result,{setupSaved:true});assert.ok(text.startsWith(saved));
  if(status==='connected')assert.match(text,/modtager draft-data/);
  else assert.doesNotMatch(text,/modtager draft-data|Chrome-bridge tilkoblet/);
 }
});

test('Setup confirmation survives pending, rejected, missing and successful bridge results',()=>{
 for(const result of [{pending:true},{error:'Netværksfejl'},{ok:false},{ok:true},null])assert.ok(formatBridgeResult(result,{setupSaved:true}).startsWith(saved));
 assert.match(formatBridgeResult({worker:true,status:'blocked'},{setupSaved:true}),/Live draft er ikke forbundet/);
 assert.match(formatBridgeResult({worker:true,status:'blocked'},{setupSaved:true}),/Brug Chrome-bridge.*Studio.*serveradgangen/);
 assert.match(formatBridgeResult({worker:true,status:'retrying'}),/forsøger at genoprette/);
 assert.doesNotMatch(formatBridgeResult({ok:true}),/Setup gemt/);
});

test('Chrome can reply after the old timeout and its five-second request window, with listener and timer cleanup',async t=>{
 const clock=handshake(t);let settled=false;
 const pending=connectBridge(async()=>({key:'test-key',workerEnabled:false})).then(value=>{settled=true;return value;});
 await Promise.resolve();clock.advance(6000);await Promise.resolve();assert.equal(settled,false);assert.equal(clock.listening,true);
 clock.reply();assert.equal((await pending).ok,true);assert.equal(clock.removed,1);assert.equal(clock.pending,0);
 clock.advance(3000);assert.equal(clock.removed,1);
});

test('An absent Chrome extension times out at eight seconds and preserves the saved Setup status',async t=>{
 const clock=handshake(t);let settled=false;
 const pending=connectBridge(async()=>({key:'test-key',workerEnabled:false})).then(value=>{settled=true;return value;});
 await Promise.resolve();clock.advance(7999);await Promise.resolve();assert.equal(settled,false);
 clock.advance(1);const result=await pending;assert.equal(result.ok,false);assert.equal(clock.listening,false);assert.equal(clock.pending,0);
 assert.ok(formatBridgeResult(result,{setupSaved:true}).startsWith(saved));assert.match(result.error,/Udvidelsen er ikke tilkoblet/);
});

test('Manual Chrome connection remains explicit even when the server-worker is enabled',async t=>{
 const clock=handshake(t),view=rundown(async()=>({key:'test-key',workerEnabled:true,workerStatus:'connected'}));
 const pending=view.button.click();assert.equal(view.button.disabled,true);await Promise.resolve();assert.equal(clock.listening,true);
 clock.reply();await pending;assert.equal(view.button.disabled,false);assert.ok(view.messages.every(message=>message.startsWith(saved)));assert.match(view.messages.at(-1),/Chrome-bridge tilkoblet/);
});

test('Manual connection rejects double clicks, preserves Setup success on network failure and permits retry',async()=>{
 let calls=0,reject;const view=rundown(()=>{calls++;return new Promise((resolve,failure)=>{reject=failure;});});
 const first=view.button.click();await view.button.click();assert.equal(calls,1);assert.equal(view.button.disabled,true);
 reject(Error('Forbindelsen blev afbrudt'));await first;assert.equal(view.button.disabled,false);assert.ok(view.messages.every(message=>message.startsWith(saved)));assert.match(view.messages.at(-1),/Forbindelsen blev afbrudt/);
 const second=view.button.click();assert.equal(calls,2);reject(Error('Stadig offline'));await second;assert.equal(view.button.disabled,false);
});

test('Server settings describe VPS operation when its worker is installed and keep HUD independence clear',()=>{
 const user={username:'producer',role:'producer'};
 const server=renderServerSettings({bridge:{workerAvailable:true,workerEnabled:true,workerStatus:'starting'}},user);
 assert.match(server,/Du behøver ikke holde Chrome åbent/);assert.match(server,/Workerstatus: starting/);assert.match(server,/LHM-HUD’en fungerer også/);assert.doesNotMatch(server,/Forbind Chrome-udvidelsen til denne server/);
 const fallback=renderServerSettings({bridge:{workerAvailable:false}},user);assert.match(fallback,/server-workeren ikke er installeret/);assert.match(fallback,/LHM-HUD’en fungerer også/);
 const blocked=renderServerSettings({bridge:{workerAvailable:true,workerEnabled:true,workerStatus:'blocked'}},user);
 assert.match(blocked,/Drafter afviser.*Brug Chrome-bridge.*Studio/);assert.match(blocked,/LHM-HUD’en fungerer også/);assert.doesNotMatch(blocked,/Du behøver ikke holde Chrome åbent/);
});
