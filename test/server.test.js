import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseLeague} from '../lib/leagues.js';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const token='test-control-token-not-for-production',bridge='test-bridge-token';
async function start(dir){const child=spawn(process.execPath,['server.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,DRAFT_WORKER_ENABLED:'false',PORT:'0',HOST:'127.0.0.1',DATA_DIR:dir,CONTROL_TOKEN:token,BRIDGE_TOKEN:bridge},stdio:['ignore','pipe','pipe']});const origin=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('Server timeout')),5000);child.stdout.on('data',d=>{text+=d;const m=text.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});child.on('exit',code=>{clearTimeout(timer);reject(Error('Server exit '+code));});child.stderr.on('data',d=>{clearTimeout(timer);reject(Error(String(d)));});});return{child,origin};}
async function stop(child){await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');});}
function sseMessages(reader){let pending='';const decoder=new TextDecoder();return async()=>{while(!pending.includes('\n\n')){const {value,done}=await reader.read();if(done)throw Error('SSE ended before the expected update');pending+=decoder.decode(value,{stream:true});}const end=pending.indexOf('\n\n'),event=pending.slice(0,end);pending=pending.slice(end+2);return JSON.parse(event.replace(/^data: /,''));};}
test('HTTP auth, SSE, preview/program, bridge room gating, persistence and source delivery',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shark-test-'));let running;
 try{
  running=await start(dir);let {origin}=running;
  const get=path=>fetch(origin+path);
  const post=(path,b,key=token,headers={})=>fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`,...headers},body:JSON.stringify(b)});
  assert.equal((await get('/')).status,200);for(const c of ['pause','studio','ingame','interview'])assert.equal((await get('/output/'+c)).status,200);
  assert.equal((await get('/assets/01-Starting-Soon.png')).status,200);
  assert.equal((await post('/api/action',{},'wrong')).status,401);
  assert.equal((await post('/api/action',{},token,{Origin:'https://evil.example'})).status,403);
  const abort=new AbortController(),sse=await fetch(origin+'/api/events',{signal:abort.signal});const reader=sse.body.getReader();assert.match(new TextDecoder().decode((await reader.read()).value),/data:/);abort.abort();
  let s=await(await get('/api/state')).json();
  let r=await post('/api/action',{type:'stage',channel:'studio',revision:s.revision,scene:{...s.preview.studio,source:'bridge',room:'X3MGLG_S',follow:true}});s=await r.json();
  const data={team1:'Alpha',team2:'Beta',phase:'PICK',bluePicks:['Ahri','','','',''],redPicks:Array(5).fill(''),blueBans:Array(5).fill(''),redBans:Array(5).fill('')};
  assert.equal((await post('/api/bridge',{room:'X3MGLG_S',game:1,data},'wrong')).status,401);
  await post('/api/bridge',{room:'OTHER_ROOM',game:1,data},bridge);s=await(await get('/api/state')).json();assert.notEqual(s.preview.studio.team1,'Alpha');
  await post('/api/bridge',{room:'X3MGLG_S',game:1,data},bridge);s=await(await get('/api/state')).json();assert.equal(s.preview.studio.team1,'Alpha');assert.notEqual(s.program.studio.team1,'Alpha');
  s=await(await post('/api/action',{type:'take',channel:'studio',revision:s.revision})).json();
  await post('/api/bridge',{room:'X3MGLG_S',game:1,data:{...data,phase:'BAN'}},bridge);s=await(await get('/api/state')).json();assert.equal(s.program.studio.phase,'BAN');
  await post('/api/bridge',{room:'X3MGLG_S',game:2,data:{...data,phase:'WRONG GAME'}},bridge);s=await(await get('/api/state')).json();assert.equal(s.program.studio.phase,'BAN');
  assert.equal((await post('/api/action',{type:'take',channel:'studio',revision:0})).status,409);
  await stop(running.child);running=await start(dir);origin=running.origin;s=await(await get('/api/state')).json();assert.equal(s.program.studio.phase,'BAN');
 }finally{if(running&&running.child.exitCode===null)await stop(running.child);await rm(dir,{recursive:true,force:true});}
});

test('Setup publishes and persists LHM metadata before TAKE while studio and interview stay independent',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shark-setup-'));let running;
 try{
  const cfg=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
  const league=parseLeague(JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url))),cfg);
  league.teams.forEach(t=>{t.players=[{name:t.id+' Player',role:'MID'}];});
  await writeFile(join(dir,'league-'+cfg.id+'.json'),JSON.stringify(league));running=await start(dir);let {origin}=running;
  const post=async(path,b,key=token)=>{const r=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify(b)});return {status:r.status,data:await r.json()};};
  const initial=await(await fetch(origin+'/api/state')).json();
  const abort=new AbortController();let setup,context;
  const events=await fetch(origin+'/api/lol/events',{headers:{Origin:'http://localhost:1349'},signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])});
  assert.equal(events.status,200);assert.equal(events.headers.get('access-control-allow-origin'),'http://localhost:1349');
  const reader=events.body.getReader(),message=sseMessages(reader);
  try{
   assert.equal((await message()).context,null);
   setup=await post('/api/setup',{leagueId:cfg.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=1',revision:initial.revision,interval:10});
   assert.equal(setup.status,200);assert.deepEqual(setup.data.program,initial.program);
   context=(await message()).context;
   assert.equal(context.blue.name,'Bikuben');assert.equal(context.red.name,'Abyssalis DK');assert.equal(context.game,1);
  }finally{await reader.cancel();abort.abort();}
  assert.deepEqual((await(await fetch(origin+'/api/lol/state')).json()).context,context);
  await stop(running.child);running=await start(dir);origin=running.origin;
  assert.deepEqual((await(await fetch(origin+'/api/lol/state')).json()).context,context);
  assert.deepEqual((await(await fetch(origin+'/api/state')).json()).program,initial.program);
  // An old state file has Setup and preview but no dedicated HUD snapshot.
  await stop(running.child);
  const legacy=JSON.parse(readFileSync(join(dir,'state.json'),'utf8'));delete legacy.setup.lol;
  await writeFile(join(dir,'state.json'),JSON.stringify(legacy));running=await start(dir);origin=running.origin;
  assert.deepEqual((await(await fetch(origin+'/api/lol/state')).json()).context,context);
  assert.ok(JSON.parse(readFileSync(join(dir,'state.json'),'utf8')).setup.lol);
  assert.equal((await fetch(origin+'/api/bridge-config')).status,401);
  const bc=await(await fetch(origin+'/api/bridge-config',{headers:{Authorization:`Bearer ${bridge}`}})).json();assert.deepEqual(bc,{room:'X3MGLG_S',game:1});
  const fields={team1:'Team 1',team2:'Team 2',phase:'PICK',bluePicks:['Aatrox','','','',''],redPicks:Array(5).fill(''),blueBans:Array(5).fill(''),redBans:Array(5).fill('')};
  await post('/api/bridge',{room:bc.room,game:1,data:fields},bridge);let s=await(await fetch(origin+'/api/state')).json();assert.equal(s.preview.studio.team1,'Bikuben');assert.equal(s.preview.studio.bluePicks[0],'Aatrox');assert.notEqual(s.program.studio.bluePicks[0],'Aatrox');
  const scored=await post('/api/action',{type:'stage',channel:'studio',revision:s.revision,scene:{...s.preview.studio,score1:1,score2:0,game:2}});assert.equal(scored.status,200);s=scored.data;
  let live=(await(await fetch(origin+'/api/lol/state')).json()).context;
  assert.equal(live.blue.score,1);assert.equal(live.red.score,0);assert.equal(live.game,2);assert.deepEqual(s.program.studio,initial.program.studio);
  const swapped=await post('/api/action',{type:'stage',channel:'studio',revision:s.revision,scene:{...s.preview.studio,swapSides:true}});assert.equal(swapped.data.preview.studio.team1,'Abyssalis DK');assert.equal(swapped.data.preview.studio.league.team1.name,'Abyssalis DK');
  live=(await(await fetch(origin+'/api/lol/state')).json()).context;
  assert.equal(live.blue.name,'Abyssalis DK');assert.equal(live.blue.score,0);assert.equal(live.red.score,1);
  const clear=await post('/api/action',{type:'stage',channel:'studio',revision:swapped.data.revision,scene:{...swapped.data.preview.studio,graphic:'clear'}});
  assert.deepEqual((await(await fetch(origin+'/api/lol/state')).json()).context,live);
  const unswapped=await post('/api/action',{type:'stage',channel:'studio',revision:clear.data.revision,scene:{...clear.data.preview.studio,swapSides:false}});
  live=(await(await fetch(origin+'/api/lol/state')).json()).context;
  assert.equal(live.blue.name,'Bikuben');assert.equal(live.blue.score,1);assert.equal(live.red.score,0);
  const blacked=await post('/api/action',{type:'blackout',channel:'studio',revision:unswapped.data.revision});
  assert.deepEqual((await(await fetch(origin+'/api/lol/state')).json()).context,live);
  assert.equal((await post('/api/worker-status',{status:'blocked'},'wrong')).status,401);
  const before=blacked.data,key=before.preview.interview.players[0].key;
  assert.equal(before.preview.interview.players.length,2);
  const rejected=await post('/api/action',{type:'stage',channel:'interview',revision:before.revision,scene:{playerKey:'unrelated-team:0'}});assert.equal(rejected.status,400);
  const interview=await post('/api/action',{type:'stage',channel:'interview',revision:before.revision,scene:{playerKey:key,player:{name:'Forged'}}});assert.equal(interview.status,200);assert.notEqual(interview.data.preview.interview.player.name,'Forged');assert.equal(interview.data.program.interview.player,null);
  const taken=await post('/api/action',{type:'take',channel:'interview',revision:interview.data.revision});assert.equal(taken.data.program.interview.playerKey,key);assert.deepEqual(taken.data.program.pause,before.program.pause);assert.deepEqual(taken.data.program.studio,before.program.studio);
  const reset=await post('/api/setup',{leagueId:cfg.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=1',revision:taken.data.revision,interval:10});assert.equal(reset.data.preview.interview.player,null);assert.equal(reset.data.program.interview.playerKey,key);

 }finally{if(running&&running.child.exitCode===null)await stop(running.child);await rm(dir,{recursive:true,force:true});}
});
