import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeControllerState} from '../public/control-state.js';

test('A delayed timer HTTP response cannot roll back a newer SSE countdown or worker state',()=>{
 const before={revision:4,countdown:{duration:600,remaining:600,endAt:601000},worker:{status:'starting'}};
 const newerEvent={revision:6,serverTime:12000,countdown:{duration:90,remaining:40,endAt:null},worker:{status:'waiting'}};
 const delayedResponse={revision:5,countdown:{duration:600,remaining:590,endAt:null}};
 let current=mergeControllerState(before,newerEvent);
 const expected=current;
 current=mergeControllerState(current,delayedResponse);
 assert.equal(current,expected);assert.deepEqual(current.countdown,newerEvent.countdown);
 assert.equal(current.serverTime,12000);assert.equal(current.worker.status,'waiting');
});

test('Same-revision heartbeats update server time and worker status while responses without worker retain it',()=>{
 const initial=mergeControllerState(undefined,{revision:1,serverTime:1000,worker:{enabled:true,status:'starting'}});
 const heartbeat=mergeControllerState(initial,{revision:1,serverTime:6000,worker:{enabled:true,status:'waiting'}});
 assert.notEqual(heartbeat,initial);assert.equal(heartbeat.serverTime,6000);assert.equal(heartbeat.worker.status,'waiting');
 const response=mergeControllerState(heartbeat,{revision:2,countdown:{duration:15,remaining:15,endAt:null}});
 assert.equal(response.worker,heartbeat.worker);assert.equal(response.revision,2);assert.equal(response.serverTime,undefined);
 assert.equal(mergeControllerState(response,{revision:1,worker:{status:'old'}}),response);
});
