import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHudControls,HUD_TOGGLE_FIELDS} from '../lhm/hud/controls.js';
import {renderHud} from '../lhm/hud/render.js';
import {createObjectiveTimerTracker} from '../lhm/hud/objective-timers.js';

const panel=Object.fromEntries(HUD_TOGGLE_FIELDS.map(field=>[field,false]));
const context={id:'match',game:1,format:'BO3',league:'Division',blue:{id:'b',name:'Blue',players:[]},red:{id:'r',name:'Red',players:[]}};
const render=(settings,variant='',status='IN_PROGRESS')=>renderHud({settings,variant,context,telemetry:{status,players:[],game:{gameTime:120}},server:'http://127.0.0.1:3000'});

test('LHM definitions assign six unique Ctrl+Alt+F1–F6 actions to the supported controls',()=>{
 const bindings=JSON.parse(readFileSync(new URL('../lhm/hud/keybinds.json',import.meta.url),'utf8'));
 assert.deepEqual(bindings.map(binding=>binding.action),HUD_TOGGLE_FIELDS);
 assert.deepEqual(bindings.map(binding=>binding.bind),[1,2,3,4,5,6].map(key=>'Ctrl+Alt+F'+key));
 assert.ok(bindings.every(binding=>typeof binding.label==='string'&&binding.label.length>0));
 const inputs=JSON.parse(readFileSync(new URL('../lhm/hud/panel.json',import.meta.url),'utf8'))[0].inputs;
 assert.ok(inputs.some(input=>input.name==='hide_objective_timers'&&input.type==='checkbox'));
});

test('Each action toggles only its corresponding visibility field and repeated presses reverse it',()=>{
 const controls=createHudControls();
 for(const field of HUD_TOGGLE_FIELDS){
  assert.equal(controls.toggle(field),true);
  assert.deepEqual(controls.getSettings(),{...panel,[field]:true});
  controls.toggle(field);assert.deepEqual(controls.getSettings(),panel);
 }
 for(const invalid of ['__proto__','server_url','unknown',null,{},['scoreboard']])assert.equal(controls.toggle(invalid),false);
 assert.deepEqual(controls.getSettings(),panel);
});

test('URL changes and repeated complete panel snapshots preserve all hotkey choices',()=>{
 const controls=createHudControls();
 controls.applyConfig({...panel,server_url:'https://old.example',player_stats_url:'http://127.0.0.1:3000'});
 for(const field of HUD_TOGGLE_FIELDS)controls.toggle(field);
 const result=controls.applyConfig({...panel,server_url:'https://new.example',player_stats_url:'http://localhost:3000'});
 for(const field of HUD_TOGGLE_FIELDS)assert.equal(result[field],true,field);
 assert.equal(result.server_url,'https://new.example');assert.equal(result.player_stats_url,'http://localhost:3000');
 assert.deepEqual(controls.applyConfig({...panel,server_url:'https://new.example',player_stats_url:'http://localhost:3000'}),result);
 assert.deepEqual(controls.applyConfig({server_url:'https://new.example'}),result);
});

test('An actual checkbox change supersedes its override without resetting other controls',()=>{
 const controls=createHudControls();controls.applyConfig(panel);
 controls.toggle('scoreboard');controls.toggle('scoreboard');controls.toggle('hidden');
 const changed=controls.applyConfig({...panel,scoreboard:true});
 assert.equal(changed.scoreboard,true);assert.equal(changed.hidden,true);
 const changedBack=controls.applyConfig({...panel,scoreboard:false});
 assert.equal(changedBack.scoreboard,false);assert.equal(changedBack.hidden,true);
});

test('An early hotkey survives the initial config, malformed updates and independent returned snapshots',()=>{
 const controls=createHudControls();controls.toggle('scoreboard');
 assert.equal(controls.applyConfig({...panel}).scoreboard,true);
 for(const malformed of [null,undefined,[],false,'invalid',{scoreboard:'false'}])assert.equal(controls.applyConfig(malformed).scoreboard,true);
 const snapshot=controls.getSettings();snapshot.scoreboard=false;
 assert.equal(controls.getSettings().scoreboard,true);
 const reloaded=createHudControls();assert.equal(reloaded.applyConfig(panel).scoreboard,false);
});

test('Existing scoreboard/show and hide/show panel actions retain their behavior and use the same override state',()=>{
 const controls=createHudControls();controls.applyConfig(panel);
 assert.equal(controls.applyAction('scoreboard','show'),true);assert.equal(controls.getSettings().scoreboard,true);
 controls.toggle('scoreboard');assert.equal(controls.getSettings().scoreboard,false);
 controls.applyAction('hide','show');assert.equal(controls.getSettings().hidden,true);
 controls.applyAction('hide','hide');assert.equal(controls.getSettings().hidden,false);
 for(const [action,value]of [['scoreboard','invalid'],['unknown','show'],[null,'show']])assert.equal(controls.applyAction(action,value),false);
});

test('Hotkeys control default HUD output while explicit draft/scoreboard variants keep their forced modes',()=>{
 const controls=createHudControls();controls.applyConfig(panel);
 assert.doesNotMatch(render(controls.getSettings()),/class="scoreboard"/);
 controls.toggle('scoreboard');assert.match(render(controls.getSettings()),/class="scoreboard"/);
 controls.toggle('scoreboard');assert.doesNotMatch(render(controls.getSettings()),/class="scoreboard"/);
 assert.match(render(controls.getSettings(),'scoreboard'),/class="scoreboard"/);
 controls.toggle('draft');assert.match(render(controls.getSettings()),/class="draft-board"/);
 controls.toggle('draft');assert.doesNotMatch(render(controls.getSettings()),/class="draft-board"/);
 assert.match(render(controls.getSettings(),'draft'),/class="draft-board"/);
 assert.match(render(controls.getSettings(),'','CHAMP_SELECT'),/class="draft-board"/);
 controls.toggle('hide_player_panels');controls.toggle('hide_partners');
 assert.doesNotMatch(render(controls.getSettings()),/class="player-panels|class="partners"/);
 controls.toggle('hidden');
 for(const variant of ['', 'draft','scoreboard'])assert.equal(render(controls.getSettings(),variant),'');
});

test('Simultaneous views keep independent local state rather than overwriting each other',()=>{
 const first=createHudControls(),later=createHudControls();first.applyConfig(panel);first.toggle('scoreboard');later.applyConfig(panel);
 assert.equal(first.getSettings().scoreboard,true);assert.equal(later.getSettings().scoreboard,false);
 first.toggle('scoreboard');later.toggle('scoreboard');
 assert.equal(first.getSettings().scoreboard,false);assert.equal(later.getSettings().scoreboard,true);
});

test('F6 hides only objective timers while their game-clock tracking continues',()=>{
 const controls=createHudControls(),tracker=createObjectiveTimerTracker();controls.applyConfig(panel);
 const telemetry={status:'IN_PROGRESS',players:[],game:{gameMode:'CLASSIC',mapName:'Map11',gameTime:1300,nextBaronTime:1458,nextDragonTime:1341}};
 const draw=now=>renderHud({context,telemetry,server:'http://localhost:3000',settings:controls.getSettings(),objectiveTimers:tracker.update({context,telemetry,now})});
 assert.match(draw(1000),/aria-label="DRAGON: 0:41"/);
 controls.toggle('hide_objective_timers');
 telemetry.game.gameTime=1301;
 const hidden=draw(2000);assert.doesNotMatch(hidden,/class="objective-timers"/);assert.match(hidden,/class="matchbar|class="partners"/);
 controls.applyConfig({...panel,server_url:'https://new.example'});
 assert.doesNotMatch(draw(2250),/class="objective-timers"/);
 telemetry.game.gameTime=1302;controls.toggle('hide_objective_timers');
 assert.match(draw(3000),/aria-label="DRAGON: 0:39"/);
 assert.match(draw(3250),/aria-label="BARON: 2:36"/);
});
