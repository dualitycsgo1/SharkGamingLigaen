import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {defaults,apply} from '../lib/state.js';
import {parseLeague} from '../lib/leagues.js';
import {setupProduction,projections,productionContext,danishDate} from '../lib/broadcast.js';
import {pauseCue,pauseGraphic,studioGraphic,interviewGraphic} from '../public/broadcast-output.js';
const config=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
const fixture=()=>JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url)));
const league=()=>parseLeague(fixture(),config);
const request={leagueId:config.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=2',interval:14,revision:0};
test('Setup atomically stages both sources without changing program; TAKE starts a shared rotation epoch',()=>{
 const initial=defaults(),next=setupProduction(initial,request,league(),1000);
 assert.deepEqual(next.program,initial.program);assert.equal(next.preview.studio.room,'X3MGLG_S');assert.equal(next.preview.studio.game,2);assert.equal(next.preview.studio.follow,true);assert.equal(next.preview.pause.league.team1.name,'Bikuben');
 const taken=apply(next,{type:'take',channel:'pause',revision:next.revision},5000);assert.equal(taken.program.pause.rotation.startedAt,5000);
 assert.equal(pauseCue(taken.program.pause,5000,'program').cue,'match');assert.equal(pauseCue(taken.program.pause,19000,'program').cue,'standings');assert.equal(pauseCue(taken.preview.pause,75000,'preview').cue,'match');assert.equal(pauseCue(taken.program.pause,75000,'program').cue,'lineup2');assert.equal(pauseCue(taken.program.pause,89000,'program').cue,'match');
 assert.throws(()=>setupProduction(next,request,league()),/ændret/);assert.throws(()=>setupProduction(initial,{...request,draftUrl:'https://example.com/draft/test'},league()),/drafter/);
});
test('Projection changes both opponents, gives tie intervals and does not double-count completed matches',()=>{
 const l=league(),m=l.matches[0],p=projections(l,m);assert.equal(p.teams[0].win.points,3);assert.deepEqual(p.teams[0].win,{points:3,min:1,max:1});assert.deepEqual(p.teams[0].loss,{points:0,min:10,max:10});assert.equal(projections(l,{...m,completed:true}).available,false);l.teams[0].points=null;assert.equal(projections(l,m).available,false);
});
test('Projection accepts only bounded BO formats and never invents results for invalid scores',()=>{
 const l=league(),m=l.matches[0];
 for(const format of ['BO1','BO3','BO5','BO7','BO9']){
  const result=projections(l,{...m,format,score1:0,score2:0,completed:false});assert.equal(result.available,true);
  assert.ok(result.teams.every(team=>['win','loss'].every(outcome=>Number.isFinite(team[outcome].min)&&Number.isFinite(team[outcome].max))));
 }
 for(const format of ['BO0','BO2','BO10','BO11','BO3.0','BO3e9','best of 3','BO3 trailing','',null,3]){
  const result=projections(l,{...m,format});assert.equal(result.available,false);assert.match(result.reason,/Kampformatet/);assert.equal(result.teams,undefined);
 }
 for(const score1 of [-1,0.5,2,Infinity])assert.equal(projections(l,{...m,format:'BO3',score1,score2:0,completed:false}).available,false);
});
test('An enormous upstream BO format returns unavailable within a bounded worker',async()=>{
 const moduleUrl=new URL('../lib/broadcast.js',import.meta.url).href;
 const worker=new Worker(`const {parentPort,workerData}=require('node:worker_threads');import(workerData).then(({projections})=>parentPort.postMessage(projections({teams:[],matches:[]},{format:'BO99999999999',completed:false})));`,{eval:true,execArgv:[],workerData:moduleUrl,resourceLimits:{maxOldGenerationSizeMb:32}});
 try{
  const result=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Projection did not reject an unbounded BO format')),2000);
   worker.once('message',value=>{clearTimeout(timer);resolve(value);});worker.once('error',error=>{clearTimeout(timer);reject(error);});
   worker.once('exit',code=>{if(code!==0){clearTimeout(timer);reject(Error('Projection worker exited '+code));}});
  });
  assert.equal(result.available,false);assert.match(result.reason,/Kampformatet/);
 }finally{await worker.terminate();}
});
test('Today uses Danish calendar day and excludes the selected match',()=>{
 assert.equal(danishDate(Date.parse('2026-12-06T23:30:00Z')),'07-12-2026');const l=league(),m=l.matches[0];const ctx=productionContext(l,m,Date.parse('2026-12-07T23:30:00Z'));assert.equal(ctx.date,'08-12-2026');assert.equal(ctx.today.length,1);assert.notEqual(ctx.today[0].id,m.id);
});
test('Every pause cue renders; studio clear is transparent and draft contains named champion images',()=>{
 const s=setupProduction(defaults(),request,league());
 for(const c of ['match','standings','today','projection','lineup1','lineup2'])assert.match(pauseGraphic(s.preview.pause,c,Date.now(),'preview'),/broadcast-page/);
 assert.equal(studioGraphic({...s.preview.studio,graphic:'clear'}),'');
 const html=studioGraphic({...s.preview.studio,bluePicks:['Aatrox','','','',''],blueBans:['Ahri','','','','']});assert.match(html,/\/champions\/Aatrox\/portrait/);assert.match(html,/\/champions\/Ahri\/icon/);assert.doesNotMatch(html,/>TOP</);
});
test('Roster parser reads only the five role and gamertag pairs',()=>{
 const f=fixture(),cards=f.sheets.find(s=>s.properties.title==='Holdkort');cards.data.push({startRow:13,startColumn:3,rowData:Array.from({length:5},(_,i)=>({values:[{formattedValue:['Top','Jungle','Mid','Bot','Support'][i]},{formattedValue:'Player '+i},{formattedValue:'excluded'}]}))});
 const l=parseLeague(f,config);const t=l.teams.find(t=>t.name==='Abyssalis DK');assert.equal(t.players[0].name,'Player 0');assert.equal(t.players.length,5);assert.deepEqual(Object.keys(t.players[0]),['role','name']);
});

test('Interview renders full-screen identity, escapes tag and retains role icon',()=>{
 const html=interviewGraphic({league:{name:'1. Division'},player:{name:'<Player>',role:'MID',team:{name:'Team'}}});
 assert.match(html,/cue-interview/);assert.match(html,/<h1>Interview<\/h1>/);assert.match(html,/&lt;Player&gt;/);assert.match(html,/roles\/mid.png/);assert.doesNotMatch(html,/<Player>/);
 assert.match(interviewGraphic({}),/Interview/);
});
