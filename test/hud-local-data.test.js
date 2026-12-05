import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hudFreshness} from '../lhm/hud/freshness.js';
import {renderHud} from '../lhm/hud/render.js';
import {createObjectiveTimerTracker} from '../lhm/hud/objective-timers.js';
import {lolContext,lolMatchFromScene} from '../lib/lol.js';
import {defaults,apply} from '../lib/state.js';

const blue={id:'a',name:'Blue',short:'BLU',score:0,players:[]};
const red={id:'b',name:'Red',short:'RED',score:0,players:[]};
function production(){
 const state=defaults();
 const scene={...state.preview.studio,game:1,league:{id:'league',name:'Division',match:{id:'match',format:'BO3'},team1:blue,team2:red},score1:0,score2:0,swapSides:false};
 state.setup={leagueId:'league',matchId:'match',updatedAt:1000,game:1};state.setup.lol=lolMatchFromScene(state.setup,scene);state.preview.studio=scene;
 return state;
}
const frame=()=>({status:'IN_PROGRESS',game:{gameTime:1300,mapNumber:11,mapName:'Map11',gameMode:'CLASSIC',nextBaronTime:1600,nextDragonTime:1500},statistics:{blue:{kills:3,gold:20000},red:{kills:1,gold:18000}},players:[{riotId:'Player#EUW',summonerName:'Player#EUW',team:'ORDER',championName:'Ahri',level:12,isDead:true,respawnTimer:21.1,scores:{kills:3,deaths:1,assists:2,creepScore:147}}]});
const baron=timers=>timers.find(timer=>timer.kind==='baron');

test('Local and metadata freshness expire independently, including missing or future timestamps',()=>{
 assert.deepEqual(hudFreshness({now:20000,telemetryAt:19900,metadataAt:1000}),{localStale:false,metadataStale:true});
 assert.deepEqual(hudFreshness({now:20000,telemetryAt:14000,metadataAt:19900}),{localStale:true,metadataStale:false});
 assert.deepEqual(hudFreshness({now:20000,telemetryAt:15000,metadataAt:5000}),{localStale:false,metadataStale:false});
 for(const telemetryAt of [undefined,0,NaN,Infinity,20001])assert.equal(hudFreshness({now:20000,telemetryAt,metadataAt:19900}).localStale,true);
});

test('A metadata outage leaves fresh local clock, scoreboard, respawn and objective timers visually unchanged',()=>{
 const props={context:lolContext(production()),telemetry:frame(),server:'http://vps.example:3000',settings:{scoreboard:true,hide_partners:true},now:20000};
 const good=renderHud({...props,...hudFreshness({now:20000,telemetryAt:19900,metadataAt:19900})});
 const remoteOutage=renderHud({...props,...hudFreshness({now:20000,telemetryAt:19900,metadataAt:1000})});
 assert.equal(remoteOutage,good);assert.doesNotMatch(remoteOutage,/matchbar stale|DATA FORÆLDEDE/);
 assert.match(remoteOutage,/data-key="respawn-value">22</);assert.match(remoteOutage,/data-key="cs">147</);assert.match(remoteOutage,/>21:40</);assert.match(remoteOutage,/aria-label="BARON: 5:00"/);
 const localOutage=renderHud({...props,...hudFreshness({now:20000,telemetryAt:14000,metadataAt:19900})});
 assert.match(localOutage,/matchbar stale/);assert.match(localOutage,/data-key="respawn-value">DEAD</);assert.doesNotMatch(localOutage,/data-key="respawn-value">22<|aria-label="BARON: 5:00"/);
});

test('Series results and blue/red swaps keep game identity and current local objective countdowns',()=>{
 let state=production();const first=lolContext(state),tracker=createObjectiveTimerTracker(),telemetry=frame();
 assert.equal(baron(tracker.update({context:first,telemetry,now:1000})).seconds,300);
 state=apply(state,{type:'series-result',channel:'studio',revision:state.revision,game:1,winnerTeamId:'a'});
 const scored=lolContext(state);assert.equal(scored.id,first.id);assert.equal(scored.blue.score,1);assert.equal(state.setup.updatedAt,1000);
 assert.equal(baron(tracker.update({context:scored,telemetry,now:1250})).seconds,300);
 const current=state.preview.studio;
 state=apply(state,{type:'stage',channel:'studio',revision:state.revision,scene:{...current,swapSides:true,team1:current.team2,team2:current.team1,score1:current.score2,score2:current.score1,league:{...current.league,team1:current.league.team2,team2:current.league.team1}}});
 const swapped=lolContext(state);assert.equal(swapped.id,first.id);assert.equal(state.setup.updatedAt,1000);assert.equal(swapped.blue.id,'b');assert.equal(swapped.red.id,'a');assert.equal(swapped.red.score,1);
 assert.equal(baron(tracker.update({context:swapped,telemetry,now:1500})).seconds,300);
});

test('A new game or Setup identity still quarantines old OCR targets; a new local target recovers',()=>{
 for(const change of [state=>apply(state,{type:'series-game',channel:'studio',revision:state.revision,game:2}),state=>({...state,setup:{...state.setup,updatedAt:2000}})]){
  const state=production(),first=lolContext(state),tracker=createObjectiveTimerTracker(),telemetry=frame();
  tracker.update({context:first,telemetry,now:1000});const context=lolContext(change(state));assert.notEqual(context.id,first.id);
  assert.equal(baron(tracker.update({context,telemetry,now:1250})).status,'unknown');
  assert.equal(baron(tracker.update({context,telemetry:{...telemetry,game:{...telemetry.game,nextBaronTime:1700}},now:1500})).seconds,400);
 }
});
