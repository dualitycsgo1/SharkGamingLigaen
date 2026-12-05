import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults,apply,channels,screens} from '../lib/state.js';
import {getCountdown,remainingCount,migrateCountdown} from '../lib/countdown.js';
import {setupProduction} from '../lib/broadcast.js';

const change=(state,command,now=1000,extra={})=>apply(state,{channel:'pause',type:'timer',command,revision:state.revision,...extra},now);
const step=(state,channel,type,now=1000,extra={})=>apply(state,{channel,type,revision:state.revision,...extra},now);
const projection=state=>{
 for(const bus of ['preview','program']){
  assert.equal(state[bus].pause.duration,state.countdown.duration);
  assert.deepEqual(state[bus].pause.timer,{remaining:state.countdown.remaining,endAt:state.countdown.endAt});
 }
};

test('One global countdown accepts idempotent start, pause and explicit reset from every channel',()=>{
 let state=defaults();assert.deepEqual(state.countdown,{duration:600,remaining:600,endAt:null});
 state=change(state,'start',1000,{channel:'studio'});assert.equal(state.countdown.endAt,601000);
 state=change(state,'start',11000,{channel:'ingame'});assert.equal(state.countdown.endAt,601000);assert.equal(remainingCount(state.countdown,11000),590);
 state=change(state,'pause',21000,{channel:'interview'});assert.deepEqual(state.countdown,{duration:600,remaining:580,endAt:null});
 state=change(state,'start',31000);assert.equal(state.countdown.endAt,611000);
 state=change(state,'reset',41000,{channel:'studio'});assert.deepEqual(state.countdown,{duration:600,remaining:600,endAt:null});projection(state);
});

test('Setting time corrects a running deadline or paused value and becomes the explicit reset baseline',()=>{
 let state=change(defaults(),'set',1000,{seconds:75});
 assert.deepEqual(state.countdown,{duration:75,remaining:75,endAt:null});
 state=change(state,'start',2000);state=change(state,'set',12000,{seconds:90,channel:'interview'});
 assert.deepEqual(state.countdown,{duration:90,remaining:90,endAt:102000});assert.equal(remainingCount(state.countdown,22000),80);
 state=change(state,'set',22000,{seconds:0,channel:'ingame'});assert.deepEqual(state.countdown,{duration:0,remaining:0,endAt:22000});assert.equal(remainingCount(state.countdown,23000),0);
 state=change(state,'set',24000,{seconds:120});assert.equal(state.countdown.endAt,144000);
 state=change(state,'pause',34000);assert.equal(state.countdown.remaining,110);
 state=change(state,'reset',35000);assert.deepEqual(state.countdown,{duration:120,remaining:120,endAt:null});projection(state);
});

test('TAKE, blackout and pause graphics/timer visibility never reset running or paused countdowns',()=>{
 for(const running of [false,true]){
  let state=change(defaults(),'set',1000,{seconds:95});
  if(running)state=change(state,'start',2000);
  const expected=structuredClone(state.countdown);
  for(const channel of channels){
   state=step(state,channel,'blackout',3000);assert.deepEqual(state.countdown,expected);
   state=step(state,channel,'take',4000);assert.deepEqual(state.countdown,expected);
  }
  for(const screen of screens){
   state=step(state,'pause','stage',5000,{scene:{...state.preview.pause,screen,duration:600,showTimer:false}});
   assert.deepEqual(state.countdown,expected);assert.equal(state.preview.pause.duration,95);
   state=step(state,'pause','take',6000);assert.deepEqual(state.countdown,expected);
   state=step(state,'pause','stage',7000,{scene:{...state.preview.pause,showTimer:true}});assert.deepEqual(state.countdown,expected);
  }
  projection(state);
 }
});

test('Timer actions change shared timing but preserve every staged and transmitted graphic',()=>{
 let state=defaults();state.preview.pause.screen=screens[1];state.program.pause.screen=screens[2];state.preview.studio.phase='NEW DRAFT';
 const withoutTiming=value=>{const copy=structuredClone(value);for(const bus of ['preview','program']){delete copy[bus].pause.timer;delete copy[bus].pause.duration;}delete copy.countdown;delete copy.revision;return copy;};
 const before=withoutTiming(state);
 state=change(state,'set',1000,{seconds:240,channel:'studio'});state=change(state,'start',2000,{channel:'interview'});
 assert.deepEqual(withoutTiming(state),before);projection(state);
});

test('Setup for the same or another match preserves global running deadlines and paused remaining time',()=>{
 const team=id=>({id,name:id,short:id,players:[],points:0,played:0});
 const league={id:'division',name:'Division',teams:[team('a'),team('b'),team('c')],matches:[{id:'one',team1Id:'a',team2Id:'b',format:'BO3',score1:0,score2:0},{id:'two',team1Id:'a',team2Id:'c',format:'BO3',score1:0,score2:0}]};
 for(const running of [false,true]){
  let state=change(defaults(),'set',1000,{seconds:73});if(running)state=change(state,'start',2000);
  const expected=structuredClone(state.countdown),program=structuredClone(state.program);
  for(const matchId of ['one','one','two']){
   state=setupProduction(state,{leagueId:'division',matchId,draftUrl:'https://drafter.lol/draft/test-room?game=1',revision:state.revision},league,5000);
   assert.deepEqual(state.countdown,expected);assert.deepEqual(state.program,program);projection(state);
  }
 }
});

test('Legacy migration preserves the authoritative program timer, including its running deadline, exactly once',()=>{
 for(const endAt of [null,500000.5]){
  const state=defaults();delete state.countdown;
  state.program.pause.duration=420;state.program.pause.timer={remaining:317,endAt};
  state.preview.pause.duration=900;state.preview.pause.timer={remaining:900,endAt:null};
  const legacy=structuredClone(state),expected={duration:420,remaining:317,endAt};
  assert.deepEqual(getCountdown(state),expected);assert.deepEqual(state,legacy,'getCountdown must not mutate');
  assert.equal(migrateCountdown(state),true);assert.deepEqual(state.countdown,expected);projection(state);
  assert.equal(migrateCountdown(state),false);
  state.program.pause.duration=999;state.program.pause.timer={remaining:999,endAt:null};
  assert.deepEqual(getCountdown(state),expected,'scene projections never become the source again');
  assert.equal(migrateCountdown(state),true);assert.deepEqual(state.countdown,expected);projection(state);
 }
});

test('Legacy apply migrates before TAKE, while serialization/restart retains elapsed wall time and paused values',()=>{
 let state=defaults();delete state.countdown;
 state.program.pause.duration=240;state.program.pause.timer={remaining:200,endAt:201000};
 state=step(state,'pause','take',11000);assert.deepEqual(state.countdown,{duration:240,remaining:200,endAt:201000});
 state=JSON.parse(JSON.stringify(state));assert.equal(migrateCountdown(state),false);assert.equal(remainingCount(state.countdown,61000),140);
 assert.equal(remainingCount(state.countdown,300000),0);
 state=change(state,'pause',61000);state=JSON.parse(JSON.stringify(state));assert.equal(migrateCountdown(state),false);assert.equal(remainingCount(state.countdown,900000),140);
});

test('Invalid edits, unsupported channels and stale revisions cannot alter global state',()=>{
 const state=change(defaults(),'start'),before=structuredClone(state);
 for(const seconds of [-1,86401,1.5,'60',null,undefined,NaN,Infinity])assert.throws(()=>change(state,'set',2000,{seconds}),/helt antal sekunder/);
 assert.throws(()=>change(state,'unknown'),/Ukendt timer/);
 assert.throws(()=>change(state,'pause',2000,{channel:'setup'}),/Ukendt kanal/);
 assert.throws(()=>change(state,'pause',2000,{revision:0}),{status:409});
 assert.deepEqual(state,before);
 const maximum=change(defaults(),'set',1000,{seconds:86400});assert.equal(maximum.countdown.duration,86400);
});
