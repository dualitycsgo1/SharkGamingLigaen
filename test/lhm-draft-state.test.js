import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lhmPickLock,lhmDraftClock,lhmDraftTeams,createLhmDraftObservation} from '../lhm/hud/draft-state.js';
import {renderHud} from '../lhm/hud/render.js';
const player={cellId:0,championId:103,team:100};
const session=()=>({myTeam:[player],theirTeam:[{cellId:5,championId:266,team:200}],timer:{phase:'BAN_PICK',adjustedTimeLeftInPhase:27900,isInfinite:false},actions:[[{id:1,actorCellId:0,championId:103,type:'pick',completed:false,isInProgress:true}]]});
const options={now:10000,receivedAt:9900};
test('LCU locks require a completed pick for the same actor and selected champion',()=>{
 const s=session();assert.equal(lhmPickLock(s,player),false);
 s.actions[0][0].completed=true;assert.equal(lhmPickLock(s,player),true);
 assert.equal(lhmPickLock(s,{...player,championId:266}),null);
 assert.equal(lhmPickLock(s,{...player,cellId:5}),null);
 assert.equal(lhmPickLock(s,{...player,championId:0,championPickIntent:103}),null);
 s.actions[0][0].type='ban';assert.equal(lhmPickLock(s,player),null);
 assert.equal(lhmPickLock({},player),null);
});
test('LCU measured milliseconds produce a labelled clock without extrapolating between updates',()=>{
 const s=session();assert.deepEqual(lhmDraftClock(s,options),{seconds:28,text:'0:28',side:'blue',label:'BLUE · PICK'});
 assert.equal(lhmDraftClock(s,{now:12000,receivedAt:9900}).text,'0:28');
 s.actions[0][0]={actorCellId:5,type:'ban',completed:false,isInProgress:true};
 assert.equal(lhmDraftClock(s,options).label,'RED · BAN');
 s.timer.adjustedTimeLeftInPhase=0;assert.equal(lhmDraftClock(s,options).text,'0:00');
 delete s.timer.adjustedTimeLeftInPhase;s.timer.timeLeftInPhase=61000;assert.equal(lhmDraftClock(s,options).text,'1:01');
});
test('Unknown side and simultaneous opposite actions use a neutral clock, not a guessed team',()=>{
 const s=session();s.myTeam=[{...player,team:1}];assert.equal(lhmDraftClock(s,options).side,null);
 s.myTeam=[player];s.actions[0].push({actorCellId:5,type:'pick',completed:false,isInProgress:true});
 assert.equal(lhmDraftClock(s,options).label,'PICK / BAN');
 s.timer.phase='FINALIZATION';s.actions=[];assert.equal(lhmDraftClock(s,options).label,'AFSLUTNING');
});
test('Absent, stale, infinite and invalid LCU timers are hidden',()=>{
 for(const receivedAt of [0,undefined,NaN,Infinity,10001,4999])assert.equal(lhmDraftClock(session(),{now:10000,receivedAt}),null);
 assert.equal(lhmDraftClock(session(),{...options,stale:true}),null);
 for(const timer of [null,{phase:'UNKNOWN',adjustedTimeLeftInPhase:1000},{phase:'BAN_PICK',isInfinite:true,adjustedTimeLeftInPhase:1000},...[NaN,Infinity,-1,'2000',3600001].map(adjustedTimeLeftInPhase=>({phase:'BAN_PICK',adjustedTimeLeftInPhase}))]){
  assert.equal(lhmDraftClock({...session(),timer},options),null);
 }
});
test('HUD exposes confirmed slot state and a measured clock while preserving unknown slots',()=>{
 const s=session();s.actions[0][0].completed=true;
 const html=renderHud({context:{blue:{name:'Blue',players:[]},red:{name:'Red',players:[]},game:1,format:'BO3'},telemetry:{status:'CHAMP_SELECT',picks:s},telemetryAt:9900,now:10000,server:'http://localhost:3000'});
 assert.match(html,/data-draft-slot="blue:0" data-draft-champion="Ahri" data-draft-locked="true"/);
 assert.match(html,/data-key="draft-clock"/);assert.match(html,/>0:28</);
 const stale=renderHud({context:{blue:{name:'Blue'},red:{name:'Red'}},telemetry:{status:'CHAMP_SELECT',picks:s},telemetryAt:4999,now:10000});
 assert.doesNotMatch(stale,/data-key="draft-clock"/);
});

test('A red-side LCU client maps its picks, bans and clock to the same red column',()=>{
 const s=session();s.myTeam[0]={...player,team:200};s.theirTeam[0].team=100;
 s.bans={myTeamBans:[103],theirTeamBans:[266]};
 const teams=lhmDraftTeams(s);assert.equal(teams.verified,true);
 assert.equal(teams.red[0].championId,103);assert.equal(teams.blue[0].championId,266);
 assert.deepEqual(teams.redBans,[103]);assert.equal(lhmDraftClock(s,options).side,'red');
 const html=renderHud({context:{blue:{name:'Blue'},red:{name:'Red'}},telemetry:{status:'CHAMP_SELECT',picks:s},telemetryAt:9900,now:10000});
 assert.match(html,/data-draft-slot="red:0" data-draft-champion="Ahri"/);
 assert.match(html,/draft-clock red/);
 s.theirTeam[0].team=undefined;assert.equal(lhmDraftClock(s,options).side,null);
});

test('Successful HTTP polls of a frozen LCU cache do not refresh its measured clock',()=>{
 const tracker=createLhmDraftObservation(),s=session();
 assert.equal(tracker.update(s,10000),10000);
 assert.equal(tracker.update(structuredClone(s),16000),10000);
 assert.equal(lhmDraftClock(s,{now:16000,receivedAt:tracker.update(s,16000)}),null);
 s.timer.adjustedTimeLeftInPhase=26000;assert.equal(tracker.update(s,16250),16250);
 assert.equal(lhmDraftClock(s,{now:16250,receivedAt:16250}).text,'0:26');
 s.timer.internalNowInEpochMs=20000;assert.equal(tracker.update(s,16500),16500);
 tracker.reset();assert.equal(tracker.update(s,20000),20000);
});
