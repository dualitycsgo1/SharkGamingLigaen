import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderHud} from '../lhm/hud/render.js';
import {renderObjectiveTimers} from '../lhm/hud/objective-timer-view.js';
import {getObjectiveTimers} from '../lhm/hud/objective-timers.js';

const context={id:'match',game:1,format:'BO3',league:'Division',blue:{id:'b',short:'BLU',name:'Blue',players:[]},red:{id:'r',short:'RED',name:'Red',players:[]}};
const telemetry=gameTime=>({status:'IN_PROGRESS',game:{gameMode:'CLASSIC',mapName:'Map11',mapNumber:11,gameTime},players:[]});

test('At most two wings appear, with only known future spawns visible',()=>{
 for(const [gameTime,label,value,wings]of [[60,'GRUBS','7:00',2],[481,'HERALD','6:59',1],[901,'BARON','4:59',1]]){
  const html=renderObjectiveTimers(getObjectiveTimers(telemetry(gameTime)));
  assert.equal((html.match(/<aside /g)||[]).length,wings);
  assert.match(html,new RegExp(`aria-label="${label}: ${value}"`));
  assert.match(html,/data-key="objective-timer-top"/);
  if(wings===2)assert.match(html,/data-key="objective-timer-dragon"/);
  else assert.doesNotMatch(html,/data-key="objective-timer-dragon"/);
 }
});

test('Elder uses its source icon; expired data never produces a LIVE or zero countdown',()=>{
 const frame=telemetry(1800);frame.game.nextDragon='Elder';frame.game.nextDragonTime=1841;frame.game.nextBaronTime=1799;
 const html=renderObjectiveTimers(getObjectiveTimers(frame));
 assert.match(html,/aria-label="ELDER: 0:41"/);assert.match(html,/assets\/objectives\/elder.png/);
 assert.doesNotMatch(html,/objective-timer-top|>LIVE<|>0:00</);
 const stale=renderObjectiveTimers(getObjectiveTimers(frame,{stale:true}));
 assert.equal(stale,'');
});

test('Normal and scoreboard HUDs include timers; draft and hide-all suppress them',()=>{
 const props={context,telemetry:telemetry(100),server:'http://localhost:3000'};
 assert.match(renderHud(props),/objective-timer-top/);
 assert.match(renderHud({...props,variant:'scoreboard'}),/objective-timer-top/);
 assert.doesNotMatch(renderHud({...props,variant:'draft'}),/objective-timer-top/);
 assert.equal(renderHud({...props,settings:{hidden:true}}),'');
 assert.doesNotMatch(renderHud({...props,objectiveTimers:[]}),/objective-timer-top/);
});

test('Older replay setting disables fixed spawns but keeps actual OCR timers',()=>{
 const frame=telemetry(100),props={context,telemetry:frame,settings:{disable_first_spawn_timers:true}};
 assert.doesNotMatch(renderHud(props),/FIRST SPAWN|>GRUBS<|>HERALD</);
 frame.game.nextDragonTime=210;
 assert.match(renderHud(props),/aria-label="DRAGON: 1:50"/);
});

test('Null live feed and already-spawned objectives leave no empty boxes or timer container',()=>{
 const frame=telemetry(1494.0448);
 Object.assign(frame.game,{nextDragon:'',nextDragonTime:null,nextBaronTime:null});
 assert.equal(renderObjectiveTimers(getObjectiveTimers(frame)),'');
 Object.assign(frame.game,{nextDragonTime:1494,nextBaronTime:1300});
 assert.equal(renderObjectiveTimers(getObjectiveTimers(frame)),'');
 Object.assign(frame.game,{nextDragonTime:1495,nextBaronTime:1600});
 let html=renderObjectiveTimers(getObjectiveTimers(frame));
 assert.match(html,/aria-label="DRAGON: 0:01"/);assert.match(html,/aria-label="BARON: 1:46"/);
 frame.game.gameTime=1495;html=renderObjectiveTimers(getObjectiveTimers(frame));
 assert.doesNotMatch(html,/objective-timer-dragon/);assert.match(html,/aria-label="BARON: 1:45"/);
 frame.game.gameTime=1600;assert.equal(renderObjectiveTimers(getObjectiveTimers(frame)),'');
 for(const status of ['available','unknown'])assert.equal(renderObjectiveTimers([{kind:'dragon',status,seconds:10}]),'');
});
