import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderHud} from '../lhm/hud/render.js';
import {renderObjectiveTimers} from '../lhm/hud/objective-timer-view.js';
import {getObjectiveTimers} from '../lhm/hud/objective-timers.js';

const context={id:'match',game:1,format:'BO3',league:'Division',blue:{id:'b',short:'BLU',name:'Blue',players:[]},red:{id:'r',short:'RED',name:'Red',players:[]}};
const telemetry=gameTime=>({status:'IN_PROGRESS',game:{gameMode:'CLASSIC',mapName:'Map11',mapNumber:11,gameTime},players:[]});

test('Only two wings appear, with the nearest known top-side spawn and Dragon',()=>{
 for(const [gameTime,label,value]of [[60,'GRUBS','7:00'],[481,'HERALD','6:59'],[901,'BARON','4:59']]){
  const html=renderObjectiveTimers(getObjectiveTimers(telemetry(gameTime)));
  assert.equal((html.match(/<aside /g)||[]).length,2);
  assert.match(html,new RegExp(`aria-label="${label}: ${value}"`));
  assert.match(html,/data-key="objective-timer-top"/);assert.match(html,/data-key="objective-timer-dragon"/);
 }
});

test('Elder uses its source icon; expired data never produces a LIVE or zero countdown',()=>{
 const frame=telemetry(1800);frame.game.nextDragon='Elder';frame.game.nextDragonTime=1841;frame.game.nextBaronTime=1799;
 const html=renderObjectiveTimers(getObjectiveTimers(frame));
 assert.match(html,/aria-label="ELDER: 0:41"/);assert.match(html,/assets\/objectives\/elder.png/);
 assert.match(html,/aria-label="BARON: —"/);assert.doesNotMatch(html,/>LIVE<|>0:00</);
 const stale=renderObjectiveTimers(getObjectiveTimers(frame,{stale:true}));
 assert.doesNotMatch(stale,/>0:41</);assert.match(stale,/AFVENTER DATA/);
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
