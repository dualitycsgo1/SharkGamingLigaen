import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createObjectiveQueue} from '../lhm/hud/objective-queue.js';
import {OBJECTIVE_DURATION_MS} from '../lhm/hud/objective-timing.js';

function fakeClock(){
 let now=0,id=0;
 const timers=new Map();
 return {
  timers,
  get now(){return now;},
  setTimer(callback,delay){const handle=++id;timers.set(handle,{callback,at:now+delay});return handle;},
  clearTimer(handle){timers.delete(handle);},
  advance(ms){
   const end=now+ms;
   while(true){
    const next=[...timers].filter(([,timer])=>timer.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
    if(!next)break;
    timers.delete(next[0]);now=next[1].at;next[1].callback();
   }
   now=end;
  }
 };
}
const event=(id,side='blue')=>({id,side,kind:'dragons',count:1});
const ids=queue=>queue.getActive().map(value=>value.id);
function fixture(){
 const clock=fakeClock(),changes=[];
 const queue=createObjectiveQueue({setTimer:clock.setTimer,clearTimer:clock.clearTimer,onChange:()=>changes.push({at:clock.now,active:ids(queue)})});
 return {clock,queue,changes};
}

test('An active objective remains for 6999 ms and advances exactly at 7000 ms before notifying',()=>{
 assert.equal(OBJECTIVE_DURATION_MS,7000);
 const {clock,queue,changes}=fixture();
 queue.enqueue([event('first'),event('second')]);
 assert.deepEqual(ids(queue),['first']);assert.deepEqual(changes,[]);
 clock.advance(6999);assert.deepEqual(ids(queue),['first']);assert.deepEqual(changes,[]);
 clock.advance(1);assert.deepEqual(ids(queue),['second']);assert.deepEqual(changes,[{at:7000,active:['second']}]);
 clock.advance(6999);assert.deepEqual(ids(queue),['second']);
 clock.advance(1);assert.deepEqual(ids(queue),[]);assert.deepEqual(changes.at(-1),{at:14000,active:[]});
});

test('Blue and red channels expire independently and getActive always returns blue before red',()=>{
 const {clock,queue,changes}=fixture();
 queue.enqueue([event('blue-1'),event('blue-2')]);
 clock.advance(2000);queue.enqueue([event('red-1','red'),event('red-2','red')]);
 assert.deepEqual(ids(queue),['blue-1','red-1']);
 clock.advance(5000);assert.deepEqual(ids(queue),['blue-2','red-1']);
 assert.deepEqual(changes,[{at:7000,active:['blue-2','red-1']}]);
 clock.advance(1999);assert.deepEqual(ids(queue),['blue-2','red-1']);
 clock.advance(1);assert.deepEqual(ids(queue),['blue-2','red-2']);
 assert.deepEqual(changes.at(-1),{at:9000,active:['blue-2','red-2']});
 clock.advance(5000);assert.deepEqual(ids(queue),['red-2']);
 clock.advance(2000);assert.deepEqual(ids(queue),[]);
});

test('Repeated polling does not restart an active timer or duplicate active/pending event IDs',()=>{
 const {clock,queue,changes}=fixture();
 queue.enqueue([event('first'),event('second')]);
 clock.advance(3000);
 queue.enqueue([event('first'),event('second'),event('first','red')]);
 assert.equal(clock.timers.size,1);assert.deepEqual(changes,[]);
 clock.advance(4000);assert.deepEqual(ids(queue),['second']);assert.equal(changes.length,1);
 clock.advance(7000);assert.deepEqual(ids(queue),[]);assert.equal(changes.length,2);
});

test('Each channel preserves FIFO order with at most three waiting events',()=>{
 const {clock,queue,changes}=fixture();
 queue.enqueue(Array.from({length:8},(_,index)=>event('blue-'+index)));
 queue.enqueue(Array.from({length:8},(_,index)=>event('red-'+index,'red')));
 assert.deepEqual(ids(queue),['blue-0','red-0']);
 for(let index=1;index<=3;index++){clock.advance(7000);assert.deepEqual(ids(queue),['blue-'+index,'red-'+index]);}
 clock.advance(7000);assert.deepEqual(ids(queue),[]);assert.equal(changes.length,8);
 assert.equal(clock.timers.size,0);
});

test('clearPending removes waiting events without changing either current expiration or notifying',()=>{
 const {clock,queue,changes}=fixture();
 queue.enqueue([event('blue-active'),event('blue-pending'),event('red-active','red'),event('red-pending','red')]);
 clock.advance(3500);queue.clearPending();
 assert.deepEqual(ids(queue),['blue-active','red-active']);assert.deepEqual(changes,[]);assert.equal(clock.timers.size,2);
 clock.advance(3499);assert.deepEqual(ids(queue),['blue-active','red-active']);
 clock.advance(1);assert.deepEqual(ids(queue),[]);assert.equal(changes.length,2);
 assert.ok(changes.every(change=>change.at===7000));
});

test('clear cancels timers and invalidates callbacks that were already queued by the event loop',()=>{
 const {clock,queue,changes}=fixture();
 queue.enqueue([event('old-blue'),event('old-pending'),event('old-red','red')]);
 const oldCallbacks=[...clock.timers.values()].map(timer=>timer.callback);
 queue.clear();assert.deepEqual(ids(queue),[]);assert.equal(clock.timers.size,0);assert.deepEqual(changes,[]);
 for(const callback of oldCallbacks)callback();
 assert.deepEqual(ids(queue),[]);assert.deepEqual(changes,[]);
 clock.advance(1000);queue.enqueue([event('new-blue')]);
 for(const callback of oldCallbacks)callback();
 assert.deepEqual(ids(queue),['new-blue']);assert.deepEqual(changes,[]);
 clock.advance(6999);assert.deepEqual(ids(queue),['new-blue']);
 clock.advance(1);assert.deepEqual(ids(queue),[]);assert.deepEqual(changes,[{at:8000,active:[]}]);
});

test('Malformed events and invalid sides are ignored without creating timers or notifications',()=>{
 const {clock,queue,changes}=fixture();
 for(const events of [null,{},'blue',[null,undefined,{},event('x','green'),event('y','__proto__'),event(''),{side:'blue',id:undefined}]])queue.enqueue(events);
 assert.deepEqual(ids(queue),[]);assert.equal(clock.timers.size,0);assert.deepEqual(changes,[]);
 queue.clearPending();queue.clear();assert.deepEqual(changes,[]);
});
