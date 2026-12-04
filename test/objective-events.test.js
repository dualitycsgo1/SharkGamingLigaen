import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dragonTypes,teamStats} from '../lhm/hud/model.js';
import {createObjectiveTracker} from '../lhm/hud/objective-events.js';

const context={id:'match-a:1',game:1,blue:{id:'a'},red:{id:'b'}};
const side=()=>({dragons:[],barons:0,heralds:0,voidgrubs:0,turretsDestroyed:0,kills:0,gold:2500});
function frame(overrides={}){
 return {status:'IN_PROGRESS',game:{gameTime:100},statistics:{blue:side(),red:side()},...overrides};
}
const input=(telemetry,now=1000,ctx=context)=>({context:ctx,telemetry,now});

test('Objective stats use actual voidgrubs and preserve typed and unknown dragon records',()=>{
 const statistics={blue:{voidgrubs:3,grubs:1,dragons:[{type:'Chemtech'},{type:'Infernal'},{type:'Elder Dragon'},{type:'not-a-type'}]},red:{turretsDestroyed:2}};
 assert.equal(teamStats(statistics,'blue').grubs,3);
 assert.equal(teamStats({blue:{grubs:2}},'blue').grubs,2);
 assert.equal(teamStats(statistics,'blue').towers,2);
 assert.deepEqual(dragonTypes(statistics,'blue'),['chemtech','infernal','elder','unknown']);
 assert.deepEqual(dragonTypes({blue:{dragonCount:3}},'blue'),[]);
 assert.equal(teamStats({blue:{dragonCount:3}},'blue').dragons,3);
 assert.deepEqual(dragonTypes({blue:{rawDragons:[{type:'Ocean'}]}},'blue'),['ocean']);
 assert.equal(teamStats(null,'blue').grubs,null);
});

test('A joined match establishes a baseline; a newly gained dragon animates once with its type',()=>{
 const tracker=createObjectiveTracker(),start=frame();
 start.statistics.red.dragons=[{type:'Chemtech'}];
 assert.deepEqual(tracker.update(input(start)),[]);
 const next=structuredClone(start);next.game.gameTime++;
 next.statistics.red.dragons.push({type:'Mountain'});
 const [event]=tracker.update(input(next,2000));
 assert.deepEqual({...event,id:undefined},{id:undefined,side:'red',kind:'dragons',count:2,delta:1,dragonType:'mountain',at:2000,gameTime:101});
 assert.deepEqual(tracker.update(input(next,2250)),[]);
 next.game.gameTime=102;next.statistics.red.dragons.push({type:'Cloud'});
 const [second]=tracker.update(input(next,3000));
 assert.equal(second.dragonType,'cloud');assert.notEqual(second.id,event.id);
});

test('Grub batches and inverse tower ownership emit once for the correct side; gold and kills do not',()=>{
 const tracker=createObjectiveTracker(),start=frame();tracker.update(input(start));
 const next=structuredClone(start);next.game.gameTime=101;
 next.statistics.blue.voidgrubs=3;next.statistics.red.turretsDestroyed=1;
 next.statistics.red.kills=4;next.statistics.blue.gold=5000;
 const events=tracker.update(input(next,2000));
 assert.deepEqual(events.map(({side,kind,count,delta})=>({side,kind,count,delta})),[
  {side:'blue',kind:'grubs',count:3,delta:3},{side:'blue',kind:'towers',count:1,delta:1}
 ]);
 assert.deepEqual(tracker.update(input(next,2250)),[]);
});

test('Missing, invalid and recovered counters never become fabricated objective events',()=>{
 const tracker=createObjectiveTracker(),start=frame();delete start.statistics.blue.heralds;
 tracker.update(input(start));
 const next=structuredClone(start);next.game.gameTime=101;next.statistics.blue.heralds=1;
 next.statistics.red.barons='1';next.statistics.red.voidgrubs=-1;
 assert.deepEqual(tracker.update(input(next,2000)),[]);
 next.game.gameTime=102;next.statistics.red.barons=1;next.statistics.red.voidgrubs=3;
 assert.deepEqual(tracker.update(input(next,3000)),[]);
 next.game.gameTime=103;next.statistics.blue.heralds=2;
 assert.equal(tracker.update(input(next,4000))[0].kind,'heralds');
 delete next.statistics.blue.heralds;
 assert.deepEqual(tracker.update(input(next,4250)),[]);
 next.statistics.blue.heralds=3;
 assert.deepEqual(tracker.update(input(next,4500)),[]);
});

test('Disconnect gaps, explicit reset, non-game status and invalid frames rebase without replaying objectives',()=>{
 for(const interrupt of ['gap','reset','status','invalid']){
  const tracker=createObjectiveTracker(),start=frame();tracker.update(input(start));
  const next=structuredClone(start);next.statistics.blue.barons=1;next.game.gameTime=101;
  let now=2000;
  if(interrupt==='gap')now=10000;
  if(interrupt==='reset')tracker.reset();
  if(interrupt==='status')tracker.update(input({status:'AWAITING'},1500));
  if(interrupt==='invalid')tracker.update(input({...start,statistics:null},1500));
  assert.deepEqual(tracker.update(input(next,now)),[],interrupt);
  next.game.gameTime=102;next.statistics.blue.barons=2;
  assert.equal(tracker.update(input(next,now+1000))[0].count,2,interrupt);
 }
});

test('Match/game changes, rewinds, forward seeks and counter rollbacks establish a fresh baseline',()=>{
 for(const change of ['match','game','backwards','forward','counter']){
  const tracker=createObjectiveTracker(),start=frame();start.statistics.blue.heralds=1;
  tracker.update(input(start));
  const next=structuredClone(start);next.statistics.blue.barons=1;next.game.gameTime=101;
  let ctx=context;
  if(change==='match')ctx={...context,id:'match-b:1'};
  if(change==='game')ctx={...context,game:2};
  if(change==='backwards')next.game.gameTime=50;
  if(change==='forward')next.game.gameTime=400;
  if(change==='counter')next.statistics.blue.heralds=0;
  assert.deepEqual(tracker.update(input(next,2000,ctx)),[],change);
  next.game.gameTime++;next.statistics.blue.barons=2;
  assert.equal(tracker.update(input(next,3000,ctx))[0].count,2,change);
 }
});

test('Normal accelerated playback remains live and mass increases produce a bounded notification batch',()=>{
 const tracker=createObjectiveTracker(),start=frame();tracker.update(input(start));
 const next=structuredClone(start);next.game.gameTime=104;
 for(const value of Object.values(next.statistics))Object.assign(value,{dragons:[{type:'Hextech'}],barons:2,heralds:2,voidgrubs:3,turretsDestroyed:3});
 const events=tracker.update(input(next,2000));
 assert.equal(events.length,4);assert.equal(new Set(events.map(e=>e.id)).size,4);
 assert.deepEqual(tracker.update(input(next,2250)),[]);
});
