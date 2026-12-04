import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults,apply,remaining,fromDrafter,parseRoom} from '../lib/state.js';
test('preview is isolated; TAKE affects only the selected source',()=>{
 let s=defaults();const original=structuredClone(s.program);
 s=apply(s,{type:'stage',channel:'pause',revision:0,scene:{...s.preview.pause,team1:'SHARKS'}});
 assert.deepEqual(s.program,original);assert.equal(s.preview.pause.team1,'SHARKS');
 s=apply(s,{type:'take',channel:'pause',revision:1},1000);
 assert.equal(s.program.pause.team1,'SHARKS');assert.deepEqual(s.program.studio,original.studio);
 assert.throws(()=>apply(s,{type:'blackout',channel:'pause',revision:0}),{status:409});
});
test('timer survives pauses, duplicate start and wall-clock progression',()=>{
 let s=defaults();const action=(command,now)=>s=apply(s,{type:'timer',channel:'pause',revision:s.revision,command},now);
 action('start',1000);assert.equal(remaining(s.program.pause.timer,11000),590);
 action('start',11000);assert.equal(remaining(s.program.pause.timer,11000),590);
 action('pause',11000);assert.equal(remaining(s.program.pause.timer,21000),590);
 action('start',21000);assert.equal(remaining(s.program.pause.timer,31000),580);
 assert.equal(remaining(s.program.pause.timer,9999999),0);action('reset',9999999);assert.equal(s.program.pause.timer.remaining,600);
});
test('validation rejects bad assets, malformed slots and invalid timer',()=>{
 const s=defaults(),stage=(channel,scene)=>apply(s,{type:'stage',channel,scene,revision:0});
 assert.throws(()=>stage('pause',{...s.preview.pause,screen:'../../.env'}));
 assert.throws(()=>stage('pause',{...s.preview.pause,duration:-1}));
 assert.throws(()=>stage('studio',{...s.preview.studio,blueBans:['Ahri']}));
 assert.throws(()=>stage('ingame',{...s.preview.ingame,interval:0}));
});
test('Drafter adapter selects the requested game and keeps blue/red sides',()=>{
 const result=fromDrafter({draftData:{type:'series',drafts:[{gameNumber:2,blueName:'Blue',redName:'Red',bluePick1:'Ahri',redBan5:'Jinx'}]}},2);
 assert.equal(result.bluePicks[0],'Ahri');assert.equal(result.redBans[4],'Jinx');assert.equal(result.blueBans.length,5);
 assert.throws(()=>fromDrafter({draftData:{type:'series',drafts:[]}},1));
 assert.equal(parseRoom('https://drafter.lol/draft/X3MGLG_S?game=1'),'X3MGLG_S');
 assert.throws(()=>parseRoom('https://evil.example/draft/foo'));
});
test('blackout preserves program and TAKE reveals it; rotation epoch is shared',()=>{
 let s=defaults();s=apply(s,{type:'blackout',channel:'ingame',revision:0});assert.equal(s.blackout.ingame,true);
 s=apply(s,{type:'take',channel:'ingame',revision:1},12345);assert.equal(s.blackout.ingame,false);assert.equal(s.program.ingame.startedAt,12345);
});
