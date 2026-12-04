import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseLeague,hydrateScene,createLeagueService,teamId} from '../lib/leagues.js';
import {defaults,apply} from '../lib/state.js';
const config=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)));
const logos=JSON.parse(readFileSync(new URL('../config/team-logos.json',import.meta.url)));
const fixture=n=>JSON.parse(readFileSync(new URL(`./fixtures/division-${n}.json`,import.meta.url)));
const league=n=>parseLeague(fixture(n),config[n-1],logos,1000);
test('all four actual sheet layouts reconcile: 39 teams, 171 matches, source ranks and zero points',()=>{
 const leagues=[1,2,3,4].map(league);
 assert.deepEqual(leagues.map(l=>l.teams.length),[10,10,10,9]);assert.deepEqual(leagues.map(l=>l.matches.length),[45,45,45,36]);
 for(const l of leagues){assert.ok(l.teams.every(t=>t.rank===1&&t.points===0));assert.ok(l.matches.every(m=>!m.completed));assert.ok(l.teams.every(t=>t.logo.startsWith('/assets/teams/')));assert.ok(l.matches.every(m=>m.round));}
 assert.equal(leagues[0].matches[0].date,'08-12-2026');assert.equal(leagues[0].matches[0].time,'19:00');
 assert.ok(leagues[3].teams.every(t=>t.name!=='OVERSIDDER'));
 assert.equal(teamId(' Sørby Connect '),teamId('Sørby Connect'));
});
test('selected match resolves both teams, logos, score and timestamp on preview only',()=>{
 const l=league(1),s=defaults();const scene=hydrateScene({...s.preview.pause,selection:{leagueId:l.id,matchId:l.matches[0].id,graphic:'match'}},l);
 assert.equal(scene.team1,'Bikuben');assert.equal(scene.team2,'Abyssalis DK');assert.match(scene.info,/08-12-2026 19:00/);assert.ok(scene.league.team1.logo);
 const staged=apply(s,{type:'stage',channel:'pause',revision:0,scene});assert.equal(staged.program.pause.team1,'Hold 1');
 const taken=apply(staged,{type:'take',channel:'pause',revision:1});assert.equal(taken.program.pause.league.team2.points,0);
 l.teams[0].points=99;assert.equal(taken.program.pause.league.team2.points,0);
});
test('cross-league teams, duplicate sides, obsolete matches and out-of-range pages are rejected',()=>{
 const l=league(1),s=defaults().preview.pause;
 assert.throws(()=>hydrateScene({...s,selection:{leagueId:l.id,team1Id:league(2).teams[0].id,team2Id:l.teams[1].id}},l),/Holdet/);
 assert.throws(()=>hydrateScene({...s,selection:{leagueId:l.id,team1Id:l.teams[0].id,team2Id:l.teams[0].id}},l),/forskellige/);
 assert.throws(()=>hydrateScene({...s,selection:{leagueId:l.id,matchId:'missing'}},l),/findes ikke/);
 assert.throws(()=>hydrateScene({...s,selection:{leagueId:l.id,graphic:'schedule',page:99}},l),/Ingen kampe/);
 const result=hydrateScene({...s,selection:{leagueId:l.id,graphic:'schedule',round:'Runde 1'}},l);assert.equal(result.league.matches.length,5);
 const manual=hydrateScene({...s,selection:null,league:{forged:true}},null);assert.equal(manual.league,null);
});
test('formula errors stay missing instead of becoming zero, and header changes fail closed',()=>{
 const d=fixture(1);d.sheets[0].data[0].rowData[7].values[8]={effectiveValue:{errorValue:{type:'REF'}},formattedValue:'#REF!'};
 const l=parseLeague(d,config[0]);assert.equal(l.teams[0].points,null);assert.match(l.warnings[0],/Manglende tal/);
 d.sheets[0].data[0].rowData[6].values[8].formattedValue='Unknown';assert.throws(()=>parseLeague(d,config[0]),/kolonner/);
});
test('server cache deduplicates reads and preserves last good data with an explicit stale flag',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'shark-league-'));let calls=0,time=1000,fail=false;
 const fetcher=async(url,options)=>{calls++;assert.equal(url.hostname,'sheets.googleapis.com');assert.ok(!url.href.includes('private-key'));assert.equal(options.headers['X-Goog-Api-Key'],'private-key');if(fail)throw Error('offline');return{ok:true,json:async()=>fixture(1)};};
 try{const service=createLeagueService({configs:config,logos,apiKey:'private-key',dir,fetcher,now:()=>time});
 const [a,b]=await Promise.all([service.get('division-1'),service.get('division-1')]);assert.equal(calls,1);assert.deepEqual(a,b);
 await service.get('division-1');assert.equal(calls,1);time+=61000;fail=true;const stale=await service.get('division-1');assert.equal(stale.stale,true);assert.equal(stale.teams.length,10);assert.equal(stale.fetchedAt,1000);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
