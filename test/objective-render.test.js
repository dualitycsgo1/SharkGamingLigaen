import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {renderHud} from '../lhm/hud/render.js';
import {renderObjectives,renderObjectiveEvent} from '../lhm/hud/objectives.js';

const context={id:'match',game:1,format:'BO3',league:'1. Division',blue:{id:'b',short:'BLU',name:'Blue',score:0,players:[]},red:{id:'r',short:'RED',name:'Red',score:0,players:[]}};
const statistics={blue:{gold:12000,kills:2,dragons:[{type:'Chemtech'}],barons:0,heralds:1,voidgrubs:3,turretsDestroyed:0},red:{gold:10000,kills:1,dragons:[],barons:0,heralds:0,voidgrubs:0,turretsDestroyed:1}};
const event={id:'objective-1',side:'blue',kind:'dragons',count:1,delta:1,dragonType:'chemtech'};

test('Objective rail renders actual dragon types and all referenced icons are bundled source assets',()=>{
 const html=renderObjectives(statistics,'blue',event);
 assert.match(html,/assets\/objectives\/chemtech\.png/);
 assert.match(html,/Void grubs: 3/);
 assert.match(html,/data-key="flash-objective-1"/);
 assert.doesNotMatch(html,/infernal\.png/);
 for(const [,path]of html.matchAll(/src="([^"]+)"/g))assert.ok(existsSync(new URL('../lhm/hud/'+path,import.meta.url)),path);
 assert.match(renderObjectives(null,'blue'),/Drakes: —/);
});

test('Objective announcements escape team text and never infer an unknown dragon type',()=>{
 const html=renderObjectiveEvent(event,{...context,blue:{...context.blue,short:'<script>'}});
 assert.match(html,/CHEMTECH DRAKE/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 const unknown=renderObjectiveEvent({...event,dragonType:'unrecognized'},context);
 assert.match(unknown,/>DRAKE<\/strong>/);assert.match(unknown,/objectives\/dragon\.png/);
 assert.equal(renderObjectiveEvent({...event,kind:'gold'},context),'');
});

test('Game mode combines scoreboard and objective events while hidden/draft mode suppresses event graphics',()=>{
 const props={context,telemetry:{status:'IN_PROGRESS',game:{gameTime:600},statistics,players:[]},server:'http://127.0.0.1:3000',settings:{scoreboard:true},events:[event]};
 const html=renderHud(props);
 assert.match(html,/MATCH STATISTICS/);assert.match(html,/data-key="event-objective-1"/);assert.match(html,/gold-lead">\+2\.0k/);
 assert.equal(renderHud({...props,settings:{hidden:true}}),'');
 assert.doesNotMatch(renderHud({...props,variant:'draft'}),/event-objective-1/);
 const index=readFileSync(new URL('../lhm/hud/index.html',import.meta.url),'utf8');
 for(const [,file]of index.matchAll(/href="([^"]+\.css)"/g))assert.ok(existsSync(new URL('../lhm/hud/'+file,import.meta.url)),file);
});
