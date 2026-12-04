import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createSseClient} from '../lib/sse.js';

class Response extends EventEmitter{
 constructor(){super();this.frames=[];this.accept=false;this.destroyed=false;this.ended=false;}
 write(frame){this.frames.push(frame);return this.accept;}
 end(){this.ended=true;this.emit('close');}
 destroy(){this.destroyed=true;this.emit('close');}
}
const noListeners=res=>{for(const event of ['drain','close','error'])assert.equal(res.listenerCount(event),0);};

test('Backpressure keeps only the latest snapshot and heartbeats never replace it',()=>{
 const res=new Response();let closed=0;const client=createSseClient(res,{onClose:()=>closed++});
 try{
  client.send('large initial snapshot');
  assert.equal(res.destroyed,false);
  for(let i=0;i<1000;i++)client.send('snapshot '+i);
  client.heartbeat(': keepalive\n\n');client.heartbeat('periodic old snapshot');
  assert.deepEqual(res.frames,['large initial snapshot']);
  res.accept=true;res.emit('drain');
  assert.deepEqual(res.frames,['large initial snapshot','snapshot 999']);
  res.emit('drain');assert.equal(res.frames.length,2);
  client.heartbeat('fresh heartbeat');assert.equal(res.frames.at(-1),'fresh heartbeat');
 }finally{client.close();}
 assert.equal(closed,1);assert.equal(res.ended,true);noListeners(res);
});

test('A stalled socket is destroyed after the deadline and releases its listeners',async()=>{
 const res=new Response();let closed=0;const client=createSseClient(res,{stallTimeoutMs:15,onClose:()=>closed++});
 client.send('first');client.send('pending');await delay(35);
 assert.equal(res.destroyed,true);assert.equal(closed,1);noListeners(res);
 client.send('ignored');client.heartbeat('ignored');client.close();res.emit('drain');assert.deepEqual(res.frames,['first']);assert.equal(closed,1);
});

test('Draining cancels the old deadline and a later blocked frame receives its own deadline',async()=>{
 const res=new Response();let closed=0;const client=createSseClient(res,{stallTimeoutMs:30,onClose:()=>closed++});
 try{
  client.send('initial');res.accept=true;res.emit('drain');await delay(45);
  assert.equal(res.destroyed,false);assert.equal(closed,0);
  res.accept=false;client.send('newly blocked');client.send('latest');res.emit('drain');
  assert.deepEqual(res.frames,['initial','newly blocked','latest']);await delay(45);
  assert.equal(res.destroyed,true);assert.equal(closed,1);noListeners(res);
 }finally{client.close();}
});

test('Disconnect and shutdown clean up once, including a queued snapshot',async()=>{
 for(const action of ['disconnect','shutdown','error']){
  const res=new Response();let closed=0;const client=createSseClient(res,{stallTimeoutMs:10,onClose:()=>closed++});
  client.send('first');client.send('queued');
  if(action==='disconnect')res.emit('close');else if(action==='error')res.emit('error',Error('socket closed'));else client.close();
  assert.equal(closed,1);noListeners(res);await delay(20);assert.equal(closed,1);
  if(action==='disconnect')assert.equal(res.destroyed,false);else assert.equal(res.destroyed,true);
 }
});
