import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getObjectiveTimers,createObjectiveTimerTracker} from '../lhm/hud/objective-timers.js';

const context={id:'match-a',game:1,blue:{id:'a'},red:{id:'b'}};
const frame=(game={},statistics={})=>({status:'IN_PROGRESS',game:{gameTime:1300,mapNumber:11,mapName:'Map11',gameMode:'CLASSIC',nextBaronTime:null,nextDragonTime:null,...game},statistics});
const byKind=(timers,kind)=>timers.find(timer=>timer.kind===kind);
const input=(telemetry,now=1000,extra={})=>({telemetry,context,now,...extra});

test('LHM targets are absolute game times, with fractional seconds rounded up',()=>{
 const timers=getObjectiveTimers(frame({gameTime:1300.7,nextBaronTime:1458,nextDragonTime:1341.2,nextDragon:'Ocean'}));
 assert.deepEqual(timers,[
  {kind:'baron',label:'BARON',icon:'barons',seconds:158,status:'countdown',source:'lhm-ocr',spawnAt:1458},
  {kind:'dragon',label:'DRAGON',icon:'ocean',seconds:41,status:'countdown',source:'lhm-ocr',spawnAt:1341.2}
 ]);
});

test('Absent, expired and invalid OCR data never claims an objective is live',()=>{
 for(const value of [undefined,null,0,-1,'1500',NaN,Infinity,1300,1299,100000,5000]){
  const timers=getObjectiveTimers(frame({nextBaronTime:value,nextDragonTime:value}));
  assert.ok(timers.every(timer=>timer.status==='unknown'&&timer.seconds===null&&timer.spawnAt===null&&timer.source===null),String(value));
 }
});

test('Only known dragon types can become asset names, including Elder',()=>{
 assert.equal(byKind(getObjectiveTimers(frame({nextDragon:'Elder Dragon',nextDragonTime:1500})),'dragon').label,'ELDER');
 assert.equal(byKind(getObjectiveTimers(frame({nextDragon:'Elder Dragon',nextDragonTime:1500})),'dragon').icon,'elder');
 for(const value of ['<script>', '../../image', '__proto__', 'constructor', {}, null]){
  const dragon=byKind(getObjectiveTimers(frame({nextDragon:value,nextDragonTime:1500})),'dragon');
  assert.equal(dragon.label,'DRAGON');assert.equal(dragon.icon,'dragons');
 }
});

test('The standard 2026 profile supplies first spawns, with OCR taking precedence',()=>{
 const timers=getObjectiveTimers(frame({gameTime:60,nextBaronTime:1300,nextDragonTime:350}));
 assert.deepEqual(timers.map(({kind,seconds,source})=>({kind,seconds,source})),[
  {kind:'baron',seconds:1240,source:'lhm-ocr'},{kind:'dragon',seconds:290,source:'lhm-ocr'},
  {kind:'grubs',seconds:420,source:'schedule'},{kind:'herald',seconds:840,source:'schedule'}
 ]);
 const scheduled=getObjectiveTimers(frame({gameTime:60}));
 assert.equal(byKind(scheduled,'dragon').seconds,240);
 assert.equal(byKind(scheduled,'baron').seconds,1140);
 assert.ok(scheduled.every(timer=>timer.source==='schedule'));
 // A retained Elder icon after rewinding must not rename the first drake.
 assert.equal(byKind(getObjectiveTimers(frame({gameTime:60,nextDragon:'Elder'})),'dragon').label,'DRAGON');
});

test('First-spawn schedules expire instead of inventing live or respawn states',()=>{
 for(const [kind,at]of [['dragon',300],['grubs',480],['herald',900],['baron',1200]]){
  assert.equal(byKind(getObjectiveTimers(frame({gameTime:at-.1})),kind).seconds,1);
  const expired=byKind(getObjectiveTimers(frame({gameTime:at})),kind);
  if(['grubs','herald'].includes(kind))assert.equal(expired,undefined);
  else assert.equal(expired.status,'unknown');
 }
 const noSchedule=getObjectiveTimers(frame({gameTime:60}),{schedules:false});
 assert.equal(noSchedule.length,2);assert.ok(noSchedule.every(timer=>timer.status==='unknown'));
});

test('Known capture counters suppress contradictory scheduled first spawns',()=>{
 const statistics={blue:{barons:1,dragonCount:1,voidgrubs:1,heralds:1}};
 const timers=getObjectiveTimers(frame({gameTime:60},statistics));
 assert.equal(timers.length,2);assert.ok(timers.every(timer=>timer.status==='unknown'));
 const actual=getObjectiveTimers(frame({gameTime:60,nextBaronTime:360},statistics));
 assert.equal(byKind(actual,'baron').source,'lhm-ocr');
});

test('Other maps, modes, non-game status, stale frames and invalid clocks cannot acquire timers',()=>{
 for(const game of [{mapNumber:12,mapName:'Map12'},{gameMode:'SWIFTPLAY'},{gameMode:'ARAM'},{gameMode:undefined},{mapNumber:undefined,mapName:undefined}])assert.deepEqual(getObjectiveTimers(frame(game)),[]);
 assert.deepEqual(getObjectiveTimers({...frame(),status:'CHAMP_SELECT'}),[]);
 for(const clock of [undefined,null,-1,'1300',NaN,Infinity,100000])assert.ok(getObjectiveTimers(frame({gameTime:clock,nextBaronTime:1500})).every(timer=>timer.status==='unknown'));
 const stale=getObjectiveTimers(frame({gameTime:60,nextBaronTime:1500}),{stale:true});
 assert.equal(stale.length,2);assert.ok(stale.every(timer=>timer.status==='unknown'));
});

test('Pause and replay speed follow the supplied game clock, not elapsed wall time',()=>{
 const tracker=createObjectiveTimerTracker(),telemetry=frame({nextBaronTime:1458});
 const first=tracker.update(input(telemetry));
 assert.equal(byKind(first,'baron').seconds,158);
 for(const now of [2000,3000,4000])assert.equal(byKind(tracker.update(input(telemetry,now)),'baron').seconds,158);
 telemetry.game.gameTime+=8;
 assert.equal(byKind(tracker.update(input(telemetry,5000)),'baron').seconds,150);
});

test('Replay seeks quarantine retained OCR targets until fresh target or explicit reset',()=>{
 const tracker=createObjectiveTimerTracker(),telemetry=frame({gameTime:1400,nextBaronTime:1458,nextDragonTime:1500});
 tracker.update(input(telemetry));
 telemetry.game.gameTime=1300;
 assert.ok(tracker.update(input(telemetry,1250)).every(timer=>timer.status==='unknown'));
 telemetry.game.nextBaronTime=1458.8;
 assert.equal(byKind(tracker.update(input(telemetry,1500)),'baron').status,'unknown');
 telemetry.game.nextBaronTime=1670;
 assert.equal(byKind(tracker.update(input(telemetry,1750)),'baron').seconds,370);
 telemetry.game.nextDragonTime=null;tracker.update(input(telemetry,2000));
 telemetry.game.nextDragonTime=1500;
 assert.equal(byKind(tracker.update(input(telemetry,2250)),'dragon').seconds,200);
});

test('Forward seeks and connection gaps do not reuse retained OCR targets',()=>{
 for(const [clock,now,extra]of [[1450,1250,{}],[1301,7000,{}],[1301,1250,{context:{...context,game:2}}]]){
  const tracker=createObjectiveTimerTracker();tracker.update(input(frame({nextBaronTime:1600})));
  assert.equal(byKind(tracker.update(input(frame({gameTime:clock,nextBaronTime:1600}),now,extra)),'baron').status,'unknown');
 }
 const tracker=createObjectiveTimerTracker();tracker.update(input(frame({nextBaronTime:1600})));
 assert.equal(byKind(tracker.update(input(frame({nextBaronTime:1600}),1250,{stale:true})),'baron').status,'unknown');
 assert.equal(byKind(tracker.update(input(frame({nextBaronTime:1600}),1500)),'baron').status,'unknown');
 tracker.reset();
 assert.equal(byKind(tracker.update(input(frame({nextBaronTime:1600}),1750)),'baron').seconds,300);
});

test('A seek can safely recalculate fixed first-spawn schedules',()=>{
 const tracker=createObjectiveTimerTracker();tracker.update(input(frame({gameTime:1300,nextBaronTime:1600})));
 const timers=tracker.update(input(frame({gameTime:60,nextBaronTime:1600}),1250));
 assert.equal(byKind(timers,'baron').source,'schedule');assert.equal(byKind(timers,'baron').seconds,1140);
 assert.equal(byKind(timers,'grubs').seconds,420);
});

test('Metadata arriving after the first live frame does not invalidate current OCR',()=>{
 const tracker=createObjectiveTimerTracker(),telemetry=frame({nextBaronTime:1600});
 tracker.update(input(telemetry,1000,{context:null}));
 assert.equal(byKind(tracker.update(input(telemetry,1250)),'baron').seconds,300);
 // Temporary metadata absence retains the last known match identity.
 tracker.update(input(telemetry,1500,{context:null}));
 assert.equal(byKind(tracker.update(input(telemetry,1750,{context:{...context,game:2}})),'baron').status,'unknown');
});
