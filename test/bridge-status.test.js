import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBridgeStatus} from '../public/bridge-status.js';
const snapshot=(extra={})=>({serverTime:100000,setup:{room:'active-room',game:2,updatedAt:95000},bridge:{room:'active-room',game:2,receivedAt:99500,data:{phase:'PICK'},provider:'extension'},...extra});

test('Only a recent payload matching the active room and game reports a live bridge',()=>{
 const status=createBridgeStatus({now:()=>100000}),state=snapshot();status.update(state);
 assert.equal(status.text(state),'BRIDGE · active-room / G2');
 for(const change of [{room:'other-room'},{game:1},{game:'2'},{receivedAt:90000},{receivedAt:100001},{receivedAt:null},{data:null}])assert.equal(status.text({...state,bridge:{...state.bridge,...change}}),'BRIDGE · INGEN NYE DATA');
 assert.equal(status.text({...state,setup:{...state.setup,updatedAt:99700}}),'BRIDGE · INGEN NYE DATA','A repeated Setup waits for a new payload even when the room/game is reused');
});

test('Bridge freshness follows the server clock even when the producer clock differs by an hour',()=>{
 for(const skew of [-3600000,3600000]){
  let localNow=100000+skew;const status=createBridgeStatus({now:()=>localNow}),state=snapshot();status.update(state);
  assert.equal(status.text(state),'BRIDGE · active-room / G2');
  localNow+=9499;assert.equal(status.text(state),'BRIDGE · active-room / G2');
  localNow+=1;assert.equal(status.text(state),'BRIDGE · INGEN NYE DATA');
 }
});

test('Action responses without serverTime retain the accepted server offset',()=>{
 let localNow=3700000;const status=createBridgeStatus({now:()=>localNow}),state=snapshot();status.update(state);
 const response=structuredClone(state);delete response.serverTime;localNow+=2000;status.update(response);
 assert.equal(status.text(response),'BRIDGE · active-room / G2');
 localNow+=8000;assert.equal(status.text(response),'BRIDGE · INGEN NYE DATA');
});

test('Blocked server offers Chrome fallback; a matching Chrome payload can still provide live data',()=>{
 const status=createBridgeStatus({now:()=>100000}),state=snapshot({worker:{enabled:true,status:'blocked'}});status.update(state);
 assert.equal(status.text(state),'BRIDGE · active-room / G2');
 state.bridge.room='wrong-room';assert.equal(status.text(state),'SERVER · AFVIST AF DRAFTER · BRUG CHROME-BRIDGE');
 state.worker.status='connected';assert.equal(status.text(state),'SERVER · AFVENTER DATA','Worker status alone cannot make mismatched data live');
});

test('Legacy manual draft uses its selected bridge target only when there is no active Setup',()=>{
 const status=createBridgeStatus({now:()=>100000}),state=snapshot({setup:null,preview:{studio:{source:'bridge',room:'active-room',game:2}}});status.update(state);
 assert.equal(status.text(state),'BRIDGE · active-room / G2');
 state.preview.studio.source='manual';assert.equal(status.text(state),'BRIDGE · INGEN NYE DATA');
 state.preview.studio.source='bridge';state.setup={room:'new-setup',game:1};assert.equal(status.text(state),'BRIDGE · INGEN NYE DATA');
 assert.equal(status.text({}),'BRIDGE · INGEN NYE DATA');
});
