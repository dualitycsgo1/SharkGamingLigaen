import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaults} from '../lib/state.js';
import {parseLeague,hydrateScene} from '../lib/leagues.js';
import {setupProduction} from '../lib/broadcast.js';
import {interviewScene} from '../lib/interview.js';
import {outputState} from '../lib/output-state.js';
import {pauseCue,pauseGraphic,studioGraphic,interviewGraphic} from '../public/broadcast-output.js';
import {leagueGraphic} from '../public/league-output.js';
const config=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
const league=parseLeague(JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url))),config);
function fixture(){
 const state=setupProduction(defaults(),{leagueId:config.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/private-room?game=1',revision:0},league,1000);
 state.program=structuredClone(state.preview);state.countdown={remaining:187,endAt:188000,duration:600};state.lastTake={pause:1000,studio:2000};
 return state;
}
test('Projected pause scenes render all rotation cues and the same global countdown',()=>{
 const state=fixture();
 for(const bus of ['program','preview']){
  const projected=outputState(state,{channel:'pause',bus,now:1000});
  assert.deepEqual(pauseCue(projected[bus].pause,30000,bus),pauseCue(state[bus].pause,30000,bus));
  for(const cue of ['match','standings','today','projection','lineup1','lineup2'])assert.equal(pauseGraphic(projected[bus].pause,cue,1000,bus,projected.countdown),pauseGraphic(state[bus].pause,cue,1000,bus,state.countdown));
 }
});
test('Projected studio, legacy league and selected interview graphics retain their visual content',()=>{
 const state=fixture();
 for(const graphic of ['draft','lineup1','lineup2','match','clear']){
  state.program.studio.graphic=graphic;
  assert.equal(studioGraphic(outputState(state,{channel:'studio'}).program.studio),studioGraphic(state.program.studio));
 }
 for(const graphic of ['match','standings','schedule']){
  state.program.pause=hydrateScene({...state.program.pause,selection:{...state.program.pause.selection,graphic}},league);
  assert.equal(leagueGraphic(outputState(state,{channel:'pause'}).program.pause),leagueGraphic(state.program.pause));
 }
 const options=interviewScene(league,state.setup);
 state.program.interview=interviewScene(league,state.setup,options.players[0]?.key||'');
 const interview=outputState(state,{channel:'interview'}).program.interview;
 assert.equal(interviewGraphic(interview),interviewGraphic(state.program.interview));
 assert.equal(Object.hasOwn(interview,'players'),false);
});
test('Public output omits private buses, setup, draft credentials and unknown nested fields',()=>{
 const state=fixture(),secret='PRIVATE-AUDIT-MARKER';
 const mark=value=>{if(!value||typeof value!=='object')return;for(const child of Object.values(value))mark(child);if(!Array.isArray(value))value.privateAudit=secret;};
 mark(state);state.setup.draftUrl=secret;state.bridge.room=secret;state.program.studio.room=secret;
 state.worker={privateAudit:secret};state.lolAliases={privateAudit:secret};state.preview.studio.phase=secret;
 for(const channel of ['pause','studio','ingame','interview']){
  const projected=outputState(state,{channel,now:3000});
  assert.equal(JSON.stringify(projected).includes(secret),false);
  assert.deepEqual(Object.keys(projected.program),[channel]);
  assert.deepEqual(Object.keys(projected.blackout),[channel]);
  assert.deepEqual(Object.keys(projected.lastTake),[channel]);
  for(const key of ['preview','setup','bridge','worker','lolAliases'])assert.equal(Object.hasOwn(projected,key),false);
  if(channel!=='pause')assert.equal(Object.hasOwn(projected,'countdown'),false);
 }
});
test('Blackout withholds the hidden program scene while authenticated preview remains independent',()=>{
 const state=fixture();state.blackout.pause=true;
 const program=outputState(state,{channel:'pause'}),preview=outputState(state,{channel:'pause',bus:'preview'});
 assert.deepEqual(program.program.pause,{});assert.equal(Object.hasOwn(program,'countdown'),false);
 assert.equal(program.blackout.pause,true);assert.equal(preview.preview.pause.team1,state.preview.pause.team1);
 assert.equal(Object.hasOwn(preview,'program'),false);
});
test('Output requires a recognized channel and bus and never shares mutable render objects',()=>{
 const state=fixture();
 for(const options of [{channel:'setup'},{channel:'pause',bus:'all'},{channel:'__proto__'}])assert.throws(()=>outputState(state,options),error=>error.status===400);
 const projected=outputState(state,{channel:'pause'});
 projected.program.pause.league.team1.name='Changed';projected.countdown.remaining=0;
 assert.notEqual(state.program.pause.league.team1.name,'Changed');assert.equal(state.countdown.remaining,187);
 const sponsor=outputState(state,{channel:'ingame'}).program.ingame;sponsor.playlist.push('untrusted');assert.equal(state.program.ingame.playlist.includes('untrusted'),false);
});
