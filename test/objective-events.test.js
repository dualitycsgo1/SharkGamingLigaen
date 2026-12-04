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

test('Explicit dragon totals override phantom or partial icon lists, including zero and invalid totals',()=>{
 const records=[{type:'Ocean'}];
 for(const dragonCount of [0,1,2])assert.equal(teamStats({blue:{dragonCount,dragons:records,rawDragons:records}},'blue').dragons,dragonCount);
 for(const dragonCount of [undefined,null,'2',-1,1.5,NaN,Infinity])assert.equal(teamStats({blue:{dragonCount,dragons:records,rawDragons:records}},'blue').dragons,null);
 assert.equal(teamStats({blue:{dragons:records}},'blue').dragons,1);
 assert.equal(teamStats({blue:{rawDragons:records}},'blue').dragons,1);
 assert.equal(teamStats({blue:{dragons:2,rawDragons:records}},'blue').dragons,2);
});

test('Observed 4.5-second phantom Ocean and changing OCR dates never announce a dragon at numeric count zero',()=>{
 const tracker=createObjectiveTracker(),next=frame();
 Object.assign(next.statistics.blue,{dragonCount:0,rawDragons:[]});
 Object.assign(next.statistics.red,{dragonCount:2,dragons:[{type:'Chemtech'},{type:'Ocean'}]});
 tracker.update(input(next));
 for(let elapsed=500;elapsed<=20000;elapsed+=500){
  next.game.gameTime=100+elapsed/1000;
  next.statistics.blue.rawDragons=elapsed>=9000?[{type:'Ocean',date:'2026-12-04T19:45:05.512Z'}]:[];
  next.statistics.blue.dragons=elapsed>=9000&&elapsed<13500?next.statistics.blue.rawDragons:[];
  next.statistics.red.dragons=[{type:'Chemtech',date:new Date(elapsed).toISOString()},{type:'Ocean',date:new Date(elapsed+1000).toISOString()}];
  assert.deepEqual(tracker.update(input(next,1000+elapsed)),[],`elapsed ${elapsed}`);
 }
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

test('Dragon counter rebounds never repeat an announcement and the next real total still announces',()=>{
 const tracker=createObjectiveTracker(),next=frame();next.statistics.blue.dragonCount=0;
 tracker.update(input(next));
 const events=[];
 for(const [index,total]of [1,0,1,0,1,2].entries()){
  next.game.gameTime=101+index;next.statistics.blue.dragonCount=total;
  next.statistics.blue.dragons=Array.from({length:total},()=>({type:'Ocean'}));
  events.push(...tracker.update(input(next,2000+index*1000)));
 }
 assert.deepEqual(events.map(({count,delta})=>({count,delta})),[{count:1,delta:1},{count:2,delta:1}]);
 assert.equal(new Set(events.map(event=>event.id)).size,2);
});

test('A partial or excess icon list cannot assign a guessed type to a new numeric dragon total',()=>{
 for(const types of [[],['Ocean'],['Chemtech','Ocean','Cloud']]){
  const tracker=createObjectiveTracker(),next=frame();next.statistics.red.dragonCount=1;
  next.statistics.red.dragons=[{type:'Chemtech'}];tracker.update(input(next));
  next.game.gameTime++;next.statistics.red.dragonCount=2;next.statistics.red.dragons=types.map(type=>({type}));
  const [event]=tracker.update(input(next,2000));assert.equal(event.count,2);assert.equal(event.dragonType,undefined);
 }
 const tracker=createObjectiveTracker(),next=frame();next.statistics.red.dragonCount=1;
 tracker.update(input(next));next.game.gameTime++;next.statistics.red.dragonCount=2;
 next.statistics.red.dragons=[{type:'Chemtech'},{type:'Ocean'}];
 assert.equal(tracker.update(input(next,2000))[0].dragonType,'ocean');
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

test('Match/game changes, rewinds and forward seeks establish a fresh baseline',()=>{
 for(const change of ['match','game','backwards','forward']){
  const tracker=createObjectiveTracker(),start=frame();start.statistics.blue.heralds=1;
  tracker.update(input(start));
  const next=structuredClone(start);next.statistics.blue.barons=1;next.game.gameTime=101;
  let ctx=context;
  if(change==='match')ctx={...context,id:'match-b:1'};
  if(change==='game')ctx={...context,game:2};
  if(change==='backwards')next.game.gameTime=50;
  if(change==='forward')next.game.gameTime=400;
  assert.deepEqual(tracker.update(input(next,2000,ctx)),[],change);
  next.game.gameTime++;next.statistics.blue.barons=2;
  assert.equal(tracker.update(input(next,3000,ctx))[0].count,2,change);
 }
});

test('An unrelated counter dip does not suppress a new objective on either side',()=>{
 const tracker=createObjectiveTracker(),next=frame();next.statistics.blue.heralds=1;
 next.statistics.red.dragonCount=2;next.statistics.red.dragons=[{type:'Chemtech'},{type:'Ocean'}];
 tracker.update(input(next));next.game.gameTime=101;
 next.statistics.blue.heralds=0;next.statistics.blue.barons=1;
 next.statistics.red.dragonCount=3;next.statistics.red.dragons.push({type:'Cloud'});
 const events=tracker.update(input(next,2000));
 assert.deepEqual(events.map(({side,kind,count})=>({side,kind,count})),[{side:'red',kind:'dragons',count:3},{side:'blue',kind:'barons',count:1}]);
 next.game.gameTime++;next.statistics.blue.heralds=1;
 assert.deepEqual(tracker.update(input(next,3000)),[]);
});

test('Missing counter recovery merges high-water marks rather than making an old total new',()=>{
 const tracker=createObjectiveTracker(),next=frame();next.statistics.blue.dragonCount=0;
 tracker.update(input(next));next.game.gameTime++;next.statistics.blue.dragonCount=1;
 assert.equal(tracker.update(input(next,2000))[0].count,1);
 for(const [index,total]of [undefined,0,1,undefined,3,2,3,4].entries()){
  next.game.gameTime=102+index;next.statistics.blue.dragonCount=total;
  const events=tracker.update(input(next,3000+index*1000));
  if(total===4)assert.deepEqual(events.map(({count,delta})=>({count,delta})),[{count:4,delta:1}]);
  else assert.deepEqual(events,[],`counter ${total}`);
 }
});

test('Suspend, invalid/status frames and long gaps retain history through a lower recovery baseline',()=>{
 for(const interrupt of ['suspend','status','invalid','gap']){
  const tracker=createObjectiveTracker(),next=frame();tracker.update(input(next));
  next.game.gameTime=101;next.statistics.blue.barons=1;
  assert.equal(tracker.update(input(next,2000))[0].count,1);
  if(interrupt==='suspend')tracker.suspend();
  if(interrupt==='status')tracker.update(input({status:'AWAITING'},2250));
  if(interrupt==='invalid')tracker.update(input({...next,statistics:null},2250));
  const now=interrupt==='gap'?12000:3000;
  next.game.gameTime=102;next.statistics.blue.barons=0;
  assert.deepEqual(tracker.update(input(next,now)),[],interrupt);
  next.game.gameTime++;next.statistics.blue.barons=1;
  assert.deepEqual(tracker.update(input(next,now+1000)),[],interrupt);
  next.game.gameTime++;next.statistics.blue.barons=2;
  const [event]=tracker.update(input(next,now+2000));assert.equal(event.count,2,interrupt);assert.equal(event.delta,1,interrupt);
 }
});

test('A reconnect absorbs unseen objectives into its baseline without announcing them on a later rebound',()=>{
 const tracker=createObjectiveTracker(),next=frame();tracker.update(input(next));tracker.suspend();
 next.game.gameTime++;next.statistics.red.barons=3;assert.deepEqual(tracker.update(input(next,2000)),[]);
 for(const [index,total]of [0,1,2,3,4].entries()){
  next.game.gameTime=102+index;next.statistics.red.barons=total;
  const events=tracker.update(input(next,3000+index*1000));
  if(total===4)assert.equal(events[0].delta,1);else assert.deepEqual(events,[]);
 }
});

test('Small backwards clock jitter retains history; real seeks and hard reset permit a new timeline',()=>{
 const tracker=createObjectiveTracker(),next=frame();tracker.update(input(next));
 next.game.gameTime=101;next.statistics.blue.barons=1;assert.equal(tracker.update(input(next,2000))[0].count,1);
 next.game.gameTime=99;next.statistics.blue.barons=0;assert.deepEqual(tracker.update(input(next,3000)),[]);
 next.game.gameTime=100;next.statistics.blue.barons=1;assert.deepEqual(tracker.update(input(next,4000)),[]);
 next.game.gameTime=101;next.statistics.blue.barons=2;assert.equal(tracker.update(input(next,5000))[0].count,2);
 for(const [index,target]of [30,500].entries()){
  const now=6000+index*2000;tracker.suspend();next.game.gameTime=target;next.statistics.blue.barons=0;
  assert.deepEqual(tracker.update(input(next,now)),[]);
  next.game.gameTime++;next.statistics.blue.barons=1;assert.equal(tracker.update(input(next,now+1000))[0].count,1);
 }
 tracker.reset();next.game.gameTime++;next.statistics.blue.barons=0;assert.deepEqual(tracker.update(input(next,10000)),[]);
 next.game.gameTime++;next.statistics.blue.barons=1;assert.equal(tracker.update(input(next,11000))[0].count,1);
});

test('Normal accelerated playback remains live and mass increases produce a bounded notification batch',()=>{
 const tracker=createObjectiveTracker(),start=frame();tracker.update(input(start));
 const next=structuredClone(start);next.game.gameTime=104;
 for(const value of Object.values(next.statistics))Object.assign(value,{dragons:[{type:'Hextech'}],barons:2,heralds:2,voidgrubs:3,turretsDestroyed:3});
 const events=tracker.update(input(next,2000));
 assert.equal(events.length,4);assert.equal(new Set(events.map(e=>e.id)).size,4);
 assert.deepEqual(tracker.update(input(next,2250)),[]);
});
