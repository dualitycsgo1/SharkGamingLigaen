import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaults,apply} from '../lib/state.js';
import {parseLeague} from '../lib/leagues.js';
import {setupProduction} from '../lib/broadcast.js';
import {lolContext} from '../lib/lol.js';
import {renderHud} from '../lhm/hud/render.js';
import {studioGraphic} from '../public/broadcast-output.js';

const config=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
function league(format='Bo3',scores=[0,0]){
 const payload=JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url)));
 // Overlay the first fixture's G4:I4 cells using the same sparse Sheets format.
 payload.sheets.find(sheet=>sheet.properties.title==='Kampoverblik').data.push({startRow:3,startColumn:6,rowData:[{values:[
  {effectiveValue:{numberValue:scores[0]}},
  format===null?{}:{formattedValue:format,effectiveValue:{stringValue:format}},
  {effectiveValue:{numberValue:scores[1]}}
 ]}]});
 return parseLeague(payload,config);
}
const request={leagueId:config.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/series-hud-test?game=1',interval:14,revision:0};
const start=(format='Bo3',extra={})=>setupProduction(defaults(),{...request,...extra},league(format),1000);
const action=(state,value)=>apply(state,{channel:'studio',revision:state.revision,...value},2000);
function markers(state){
 const html=renderHud({context:lolContext(state),telemetry:{status:'IN_PROGRESS',game:{gameTime:1300},players:[]},settings:{hide_partners:true,hide_player_panels:true},server:'http://localhost:3000'});
 const racks=[...html.matchAll(/<div class="series"[^>]*>([\s\S]*?)<\/div>/g)];
 assert.equal(racks.length,2,'HUD contains a series rack for each side');
 return racks.map(([,rack])=>({boxes:[...rack.matchAll(/<i\b/g)].length,wins:[...rack.matchAll(/class="won"/g)].length}));
}

test('Sheet BO3 and BO5 reach both the HUD win racks and the studio match graphic',()=>{
 for(const [format,boxes]of [['Bo3',2],['BO5',3]]){
  const state=start(format);
  assert.equal(lolContext(state).format,format.toUpperCase());
  assert.deepEqual(markers(state),[{boxes,wins:0},{boxes,wins:0}]);
  const html=studioGraphic({...state.preview.studio,graphic:'match'});
  assert.match(html,new RegExp(`<span>${format.toUpperCase()}</span>`));
 }
});

test('One registered win lights one HUD marker without TAKE and cannot count twice',()=>{
 let state=start();const originalProgram=structuredClone(state.program),winner=lolContext(state).blue.id;
 state=action(state,{type:'series-result',game:1,winnerTeamId:winner});
 assert.equal(lolContext(state).blue.score,1);
 assert.deepEqual(markers(state),[{boxes:2,wins:1},{boxes:2,wins:0}]);
 state=action(state,{type:'series-result',game:1,winnerTeamId:winner});
 assert.equal(lolContext(state).blue.score,1);
 assert.deepEqual(markers(state),[{boxes:2,wins:1},{boxes:2,wins:0}]);
 assert.deepEqual(state.program,originalProgram,'registering a winner does not TAKE studio or other outputs');
});

test('Wins follow stable team identity through a side swap and correcting the winning team',()=>{
 let state=start();const originalProgram=structuredClone(state.program),teamA=lolContext(state).blue.id,teamB=lolContext(state).red.id;
 state=action(state,{type:'series-result',game:1,winnerTeamId:teamA});
 state=action(state,{type:'series-game',game:2});
 // HTTP staging resolves the requested side order before passing a scene to apply.
 const scene=structuredClone(state.preview.studio);
 scene.swapSides=true;
 [scene.team1,scene.team2]=[scene.team2,scene.team1];
 [scene.score1,scene.score2]=[scene.score2,scene.score1];
 [scene.league.team1,scene.league.team2]=[scene.league.team2,scene.league.team1];
 state=action(state,{type:'stage',scene});
 assert.equal(lolContext(state).red.id,teamA);assert.equal(lolContext(state).blue.id,teamB);
 assert.equal(lolContext(state).game,2);
 assert.deepEqual(markers(state),[{boxes:2,wins:0},{boxes:2,wins:1}]);
 state=action(state,{type:'series-result',game:2,winnerTeamId:teamA});
 assert.deepEqual(markers(state),[{boxes:2,wins:0},{boxes:2,wins:2}]);
 state=action(state,{type:'series-result',game:2,winnerTeamId:teamB});
 assert.deepEqual(markers(state),[{boxes:2,wins:1},{boxes:2,wins:1}]);
 assert.deepEqual(state.program,originalProgram);
});

test('Missing Sheet format requires an explicit Setup choice which reaches BO5 graphics',()=>{
 assert.throws(()=>start(null),/format/i);
 const manual=start(null,{format:'BO5'});
 assert.equal(manual.setup.formatSource,'manual');
 assert.equal(lolContext(manual).format,'BO5');
 assert.deepEqual(markers(manual),[{boxes:3,wins:0},{boxes:3,wins:0}]);
 assert.match(studioGraphic({...manual.preview.studio,graphic:'match'}),/<span>BO5<\/span>/);
 const fromSheet=start('Bo3',{format:'BO5'});
 assert.equal(fromSheet.setup.formatSource,'sheet');assert.equal(lolContext(fromSheet).format,'BO3');
});

test('A 2–0 Sheet score only completes a series with a valid format requiring two wins',()=>{
 for(const format of [null,'','BO2','BO3 trailing','BO99999999999']){
  const match=league(format,[2,0]).matches.find(match=>match.id==='row-4');
  assert.equal(match.completed,false,`Unknown format ${format} cannot establish a series winner`);
 }
 assert.equal(league('Bo3',[2,0]).matches.find(match=>match.id==='row-4').completed,true);
 assert.equal(league('BO5',[2,0]).matches.find(match=>match.id==='row-4').completed,false);
});
