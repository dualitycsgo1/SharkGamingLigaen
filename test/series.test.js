import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults,apply} from '../lib/state.js';
import {setupProduction} from '../lib/broadcast.js';
import {lolContext} from '../lib/lol.js';
import {normalizeSeriesFormat,seriesSummary} from '../lib/series.js';

const team=id=>({id,name:`Team ${id}`,short:id.toUpperCase(),logo:'',players:[],points:0,played:0,wins:0,losses:0});
const league=(format='BO3',score1=0,score2=0)=>({id:'division',name:'Division',teams:[team('a'),team('b'),team('c')],matches:[{id:'one',team1Id:'a',team2Id:'b',format,score1,score2,completed:false,round:'1',date:'05-12-2026',time:'19:00'},{id:'two',team1Id:'a',team2Id:'c',format:'BO3',score1:0,score2:0,completed:false,round:'2',date:'06-12-2026',time:'19:00'}]});
const request={leagueId:'division',matchId:'one',draftUrl:'https://drafter.lol/draft/test-room?game=1',revision:0};
const setup=(format='BO3',score1=0,score2=0,extra={})=>setupProduction(defaults(),{...request,...extra},league(format,score1,score2),1000);
const action=(state,type,payload={})=>apply(state,{channel:'studio',type,revision:state.revision,...payload},2000);
const result=(state,game,winnerTeamId)=>action(state,'series-result',{game,winnerTeamId});
function swap(state){const scene=structuredClone(state.preview.studio);scene.swapSides=!scene.swapSides;[scene.team1,scene.team2]=[scene.team2,scene.team1];[scene.score1,scene.score2]=[scene.score2,scene.score1];[scene.league.team1,scene.league.team2]=[scene.league.team2,scene.league.team1];return action(state,'stage',{scene});}

test('Setup uses valid Sheet format and requires an explicit fallback for missing or invalid formats',()=>{
 for(const format of ['BO1',' bo3 ','Bo5']){
  const state=setup(format,0,0,{format:'BO1'});
  assert.equal(state.setup.series.format,format.trim().toUpperCase());assert.equal(state.setup.formatSource,'sheet');
 }
 for(const format of ['',null,'BO2','BO7','BO9','BO999999','best of 3']){
  assert.throws(()=>setup(format),/Vælg BO1, BO3 eller BO5/);
  const fallback=setup(format,0,0,{format:'BO5'});
  assert.equal(fallback.setup.format,'BO5');assert.equal(fallback.setup.formatSource,'manual');
  assert.equal(lolContext(fallback).format,'BO5');assert.equal(fallback.preview.studio.league.match.format,'BO5');
 }
 for(const value of [undefined,3,{},'BO3 trailing','BO03'])assert.equal(normalizeSeriesFormat(value),null);
 assert.throws(()=>setup('BO1',0,0,{draftUrl:'https://drafter.lol/draft/test-room?game=2'}),/mellem 1 og 1/);
});

test('A winner updates HUD metadata and matching preview scores without TAKE; repeat, switch and undo are idempotent',()=>{
 const initial=setup(),program=structuredClone(initial.program);
 let state=result(initial,1,'a');
 assert.equal(lolContext(state).blue.score,1);assert.equal(lolContext(state).red.score,0);
 assert.equal(state.preview.studio.score1,1);assert.equal(state.preview.pause.league.match.score1,1);assert.deepEqual(state.program,program);
 state=result(state,1,'a');assert.equal(lolContext(state).blue.score,1);
 state=result(state,1,'b');assert.equal(lolContext(state).blue.score,0);assert.equal(lolContext(state).red.score,1);
 state=result(state,1,null);assert.deepEqual(state.setup.series.results,{});assert.equal(lolContext(state).red.score,0);
 state=result(state,1,null);assert.equal(lolContext(state).red.score,0);
 assert.equal(initial.setup.lol.blue.score,0);
 assert.throws(()=>apply(state,{channel:'studio',type:'series-result',revision:0,game:1,winnerTeamId:'a'}),{status:409});
});

test('Wins follow stable team identity through side swaps; Sheet-order match scores remain canonical',()=>{
 let state=result(setup(),1,'a');state=swap(state);
 assert.equal(lolContext(state).blue.id,'b');assert.equal(lolContext(state).blue.score,0);
 assert.equal(lolContext(state).red.id,'a');assert.equal(lolContext(state).red.score,1);
 assert.equal(state.preview.studio.league.match.team1Id,'a');assert.equal(state.preview.studio.league.match.score1,1);
 state=result(state,2,'b');assert.equal(lolContext(state).blue.score,1);assert.equal(lolContext(state).red.score,1);
 state=swap(state);assert.deepEqual(state.setup.series.results,{'1':'a','2':'b'});
});

test('BO3 and BO5 enforce winning thresholds, game capacity and chronological completion',()=>{
 let bo3=result(result(setup(),1,'a'),2,'a');
 assert.equal(seriesSummary(bo3.setup.series).completed,true);assert.equal(seriesSummary(bo3.setup.series).winnerTeamId,'a');
 assert.throws(()=>result(bo3,3,'b'),/afgjort/);assert.throws(()=>action(bo3,'series-game',{game:3}),/afgjort/);
 bo3=result(bo3,2,null);bo3=result(bo3,2,'b');bo3=result(bo3,3,'a');
 assert.equal(lolContext(bo3).blue.score,2);assert.equal(lolContext(bo3).red.score,1);
 assert.throws(()=>result(bo3,2,'a'),/afgjort/);
 let bo5=setup('BO5');for(const [game,winner]of [[1,'a'],[2,'b'],[3,'a'],[4,'b'],[5,'a']])bo5=result(bo5,game,winner);
 assert.equal(seriesSummary(bo5.setup.series).winsNeeded,3);assert.equal(seriesSummary(bo5.setup.series).decidedGame,5);
 assert.equal(lolContext(bo5).blue.score,3);assert.equal(lolContext(bo5).red.score,2);
 for(const game of [0,6,1.5,'1',NaN])assert.throws(()=>result(setup(),game,'a'),/Game skal/);
 for(const id of ['outsider','blue',undefined,{}])assert.throws(()=>result(setup(),1,id),/kampens hold/);
 assert.throws(()=>apply(setup(),{channel:'ingame',type:'series-result',revision:1,game:1,winnerTeamId:'a'}),/Ukendt handling/);
});

test('Imported scores form a protected baseline and legacy state initializes lazily',()=>{
 let state=setup('BO3',1,0,{draftUrl:'https://drafter.lol/draft/test-room?game=2'});
 assert.equal(state.setup.series.baseGames,1);assert.throws(()=>result(state,1,'a'),/importerede resultat/);
 assert.throws(()=>result(state,1,null),/importerede resultat/);
 state=result(state,2,'b');assert.equal(lolContext(state).blue.score,1);assert.equal(lolContext(state).red.score,1);
 const legacy=setup('BO3',1,0,{draftUrl:'https://drafter.lol/draft/test-room?game=2'});delete legacy.setup.series;delete legacy.setup.format;delete legacy.setup.formatSource;
 const migrated=result(legacy,2,'a');assert.equal(migrated.setup.series.baseGames,1);assert.equal(lolContext(migrated).blue.score,2);
 assert.throws(()=>setup('BO3',2,2),/Begge hold/);
});

test('Selecting the next game updates only active setup and preview, clears previous draft and preserves all wins',()=>{
 let state=result(setup('BO5'),1,'a');state.preview.studio.bluePicks[0]='Ahri';state.preview.studio.redBans[4]='Jinx';
 state=action(state,'take');const program=structuredClone(state.program);
 state=action(state,'series-game',{game:2});
 assert.equal(state.setup.game,2);assert.equal(lolContext(state).game,2);assert.equal(state.preview.studio.game,2);assert.match(state.setup.draftUrl,/\?game=2$/);
 assert.ok(state.preview.studio.bluePicks.every(value=>value===''));assert.ok(state.preview.studio.redBans.every(value=>value===''));
 assert.deepEqual(state.program,program);assert.equal(lolContext(state).blue.score,1);
 state.preview.studio.bluePicks[0]='Ahri';state=action(state,'series-game',{game:2});assert.equal(state.preview.studio.bluePicks[0],'Ahri');
});

test('Reloading the same Setup or persisted state preserves the ledger and side orientation; a new match starts fresh',()=>{
 let state=result(setup(),1,'a');state=swap(state);
 state=JSON.parse(JSON.stringify(state));
 state=setupProduction(state,{...request,revision:state.revision},league(),3000);
 assert.deepEqual(state.setup.series.results,{'1':'a'});assert.equal(lolContext(state).red.id,'a');assert.equal(lolContext(state).red.score,1);
 const next=setupProduction(state,{...request,matchId:'two',revision:state.revision},league(),4000);
 assert.deepEqual(next.setup.series.results,{});assert.deepEqual(next.setup.series.baseScores,{a:0,c:0});assert.equal(lolContext(next).blue.id,'a');assert.equal(lolContext(next).red.id,'c');
});

test('Manual scores remain a baseline and graphics-only stage does not replace results or mutate request data',()=>{
 let state=setup();const manual={...structuredClone(state.preview.studio),score1:1,game:2};
 const before=structuredClone(manual);
 state=action(state,'stage',{scene:manual});assert.deepEqual(manual,before);assert.equal(state.setup.series.baseGames,1);assert.equal(lolContext(state).blue.score,1);
 state=result(state,2,'b');const ledger=structuredClone(state.setup.series);
 state=action(state,'stage',{scene:{...structuredClone(state.preview.studio),graphic:'clear'}});
 assert.deepEqual(state.setup.series,ledger);assert.equal(lolContext(state).red.score,1);
 const reload=setupProduction(state,{...request,draftUrl:'https://drafter.lol/draft/test-room?game=2',revision:state.revision},league(),3000);
 assert.deepEqual(reload.setup.series,ledger);
});

test('Changing Sheet format on Setup preserves compatible results and rejects a conflicting shorter series',()=>{
 let state=result(result(setup('BO3'),1,'a'),2,'b');
 state=setupProduction(state,{...request,revision:state.revision},league('BO5'),3000);
 assert.equal(state.setup.format,'BO5');assert.deepEqual(state.setup.series.results,{'1':'a','2':'b'});
 assert.throws(()=>setupProduction(state,{...request,revision:state.revision},league('BO1'),4000),/Ugyldigt game|afgjort|For mange game-resultater/);
});
