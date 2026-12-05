import {test} from 'node:test';
import assert from 'node:assert/strict';
import {secureRandomUUID} from '../public/browser-crypto.js';
import {mountSetup,connectBridge} from '../public/production-controls.js';
import {mountInterview} from '../public/interview-controls.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function override(t,name,value){
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,name);
 Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
 t.after(()=>{if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
}
const insecureCrypto=()=>({getRandomValues(bytes){for(let i=0;i<bytes.length;i++)bytes[i]=i;return bytes;}});
const mockRoot=()=>({dataset:{},isConnected:true,innerHTML:'',form:{},discard:{},querySelector(selector){return selector==='form'?this.form:selector==='#interview-discard'?this.discard:null;}});

test('Native randomUUID is preferred and called with its crypto receiver',()=>{
 const expected='01234567-89ab-4cde-8fed-0123456789ab';let called=0;
 const provider={randomUUID(){assert.equal(this,provider);called++;return expected;},getRandomValues(){assert.fail('Unneeded fallback');}};
 assert.equal(secureRandomUUID(provider),expected);assert.equal(called,1);
});

test('HTTP fallback uses 16 CSPRNG bytes with UUID v4 version and variant bits',()=>{
 let called=0;
 const provider={getRandomValues(bytes){assert.equal(this,provider);assert.ok(bytes instanceof Uint8Array);assert.equal(bytes.length,16);called++;for(let i=0;i<16;i++)bytes[i]=i;return bytes;}};
 assert.equal(secureRandomUUID(provider),'00010203-0405-4607-8809-0a0b0c0d0e0f');assert.equal(called,1);
 assert.match(secureRandomUUID({getRandomValues(bytes){bytes.fill(255);return bytes;}}),uuid);
});

test('Missing cryptographic randomness fails instead of producing a weak bridge nonce',()=>{
 for(const provider of [null,{}, {randomUUID:false}, {getRandomValues:'not a function'}])assert.throws(()=>secureRandomUUID(provider),/sikker ID-generering/);
 assert.throws(()=>secureRandomUUID({getRandomValues(){throw Error('CSPRNG failed');}}),/CSPRNG failed/);
});

test('Setup and Interview render when HTTP exposes getRandomValues but not randomUUID',async t=>{
 override(t,'crypto',insecureCrypto());
 const setup=mockRoot();
 mountSetup({root:setup,state:{revision:1},post:async()=>({leagues:[]}),onDone(){},onDirty(){}});
 await Promise.resolve();
 assert.match(setup.dataset.setupOwner,uuid);assert.match(setup.innerHTML,/Kampopsætning/);assert.match(setup.innerHTML,/Fortsæt/);
 const interview=mockRoot();
 const state={setup:{matchId:'m',leagueId:'l',team1:'Alpha',team2:'Bravo'},preview:{interview:{matchId:'m',league:{id:'l'},players:[]}}};
 mountInterview({root:interview,state,post:async()=>assert.fail('Cached roster requires no request'),stage(){},onDirty(){},discard(){},notice(){}});
 assert.match(interview.dataset.interviewOwner,uuid);assert.match(interview.innerHTML,/interview-form/);assert.match(interview.innerHTML,/Alpha \/ Bravo/);
});

test('HTTP bridge handshake sends a CSPRNG nonce and accepts only its matching same-origin reply',async t=>{
 let handler,payload,removed=false,randomCalls=0;
 override(t,'crypto',{getRandomValues(bytes){randomCalls++;bytes.fill(0x9b);return bytes;}});
 const origin='http://control.example:3000';
 const window={postMessage(message,target){
  payload=message;assert.equal(target,origin);assert.match(message.nonce,uuid);
  handler({source:window,origin:'http://other.example',data:{type:'shark:configured',nonce:message.nonce,ok:false}});
  handler({source:window,origin,data:{type:'shark:configured',nonce:'wrong',ok:false}});
  handler({source:window,origin,data:{type:'shark:configured',nonce:message.nonce,ok:true}});
 }};
 override(t,'window',window);override(t,'location',{origin});
 override(t,'addEventListener',(name,fn)=>{assert.equal(name,'message');handler=fn;});
 override(t,'removeEventListener',(name,fn)=>{assert.equal(name,'message');assert.equal(fn,handler);removed=true;});
 const result=await connectBridge(async path=>{assert.equal(path,'/api/bridge-key');return {key:'test-bridge-key',workerEnabled:false};});
 assert.equal(result.ok,true);assert.equal(payload.type,'shark:configure');assert.equal(payload.key,'test-bridge-key');assert.equal(randomCalls,1);assert.equal(removed,true);
});
