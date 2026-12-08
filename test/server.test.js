import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseLeague} from '../lib/leagues.js';
import {defaults} from '../lib/state.js';
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
const token='test-control-token-not-for-production',bridge='test-bridge-token';
const authorizedFetch=(url,options={})=>fetch(url,{...options,headers:{Authorization:`Bearer ${token}`,...options.headers}});
async function start(dir){const child=spawn(process.execPath,['server.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,DRAFT_WORKER_ENABLED:'false',PORT:'0',HOST:'127.0.0.1',DATA_DIR:dir,CONTROL_TOKEN:token,BRIDGE_TOKEN:bridge},stdio:['ignore','pipe','pipe']});const origin=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('Server timeout')),5000);child.stdout.on('data',d=>{text+=d;const m=text.match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timer);resolve(m[0]);}});child.on('exit',code=>{clearTimeout(timer);reject(Error('Server exit '+code));});child.stderr.on('data',d=>{clearTimeout(timer);reject(Error(String(d)));});});return{child,origin};}
async function stop(child){await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');});}
function sseMessages(reader){let pending='';const decoder=new TextDecoder();return async()=>{while(!pending.includes('\n\n')){const {value,done}=await reader.read();if(done)throw Error('SSE ended before the expected update');pending+=decoder.decode(value,{stream:true});}const end=pending.indexOf('\n\n'),event=pending.slice(0,end);pending=pending.slice(end+2);return JSON.parse(event.replace(/^data: /,''));};}

test('Draft clock HTTP heartbeats publish fresh samples without conflicting with producer edits',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shark-draft-clock-'));let running;
 try{
  const initial=defaults(),data={team1:'Blue',team2:'Red',phase:'PICK / BAN',bluePicks:['Ahri','','','',''],redPicks:Array(5).fill(''),blueBans:Array(5).fill(''),redBans:Array(5).fill(''),bluePickLocks:[false,false,false,false,false],redPickLocks:Array(5).fill(false)};
  for(const bus of ['preview','program'])Object.assign(initial[bus].studio,{...data,source:'bridge',room:'selected-room',game:1,follow:true});
  await writeFile(join(dir,'state.json'),JSON.stringify(initial));running=await start(dir);const {origin}=running;
  const send=async sample=>{
   const response=await fetch(origin+'/api/bridge',{method:'POST',headers:{Authorization:`Bearer ${bridge}`,'Content-Type':'application/json'},body:JSON.stringify({room:'selected-room',game:1,data:sample})});
   assert.equal(response.status,200,await response.text());
  };
  const before=await(await authorizedFetch(origin+'/api/state')).json();
  const clock={side:'red',action:'ban',slot:3,remaining:27,receivedAt:9999999999999,private:'excluded'};
  await send({...data,draftClock:clock});
  const first=await(await fetch(origin+'/api/output/state?channel=studio')).json();
  assert.equal(first.revision,before.revision);assert.equal(first.program.studio.draftClock.remaining,27);
  assert.ok(first.program.studio.draftClock.receivedAt<=first.serverTime);
  assert.deepEqual(Object.keys(first.program.studio.draftClock).sort(),['action','receivedAt','remaining','side','slot']);
  await send({...data,draftClock:{...clock,remaining:26}});
  const second=await(await authorizedFetch(origin+'/api/state')).json();
  assert.equal(second.revision,before.revision);assert.equal(second.preview.studio.draftClock.remaining,26);
  // An editor opened before both clock updates can still save with its revision.
  const stage=await authorizedFetch(origin+'/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'stage',channel:'studio',revision:before.revision,scene:before.preview.studio})});
  assert.equal(stage.status,200,await stage.text());
  const edited=await(await authorizedFetch(origin+'/api/state')).json();
  await send({...data,bluePickLocks:[true,false,false,false,false],draftClock:{...clock,remaining:25}});
  const locked=await(await authorizedFetch(origin+'/api/state')).json();assert.equal(locked.revision,edited.revision+1);
  // An older extension provides no clock and no confirmation metadata.
  const {bluePickLocks,redPickLocks,...legacy}=data;await send(legacy);
  const cleared=await(await fetch(origin+'/api/output/state?channel=studio')).json();
  assert.equal(cleared.program.studio.draftClock,null);assert.deepEqual(cleared.program.studio.bluePickLocks,Array(5).fill(null));
 }finally{
  if(running&&running.child.exitCode===null)await stop(running.child);
  const absolute=resolve(dir);assert.ok(absolute.startsWith(resolve(tmpdir())+sep)&&absolute.split(sep).at(-1).startsWith('shark-draft-clock-'));
  await rm(absolute,{recursive:true,force:true});
 }
});

test('Global countdown migrates the live deadline, broadcasts edits and survives TAKE, blackout and restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shark-countdown-'));let running;
 try{
  const legacy=defaults(),deadline=Date.now()+120000;
  delete legacy.countdown;
  legacy.program.pause.timer={remaining:120,endAt:deadline};
  legacy.preview.pause.timer={remaining:600,endAt:null};
  await writeFile(join(dir,'state.json'),JSON.stringify(legacy));
  running=await start(dir);let {origin}=running;
  let state=await(await authorizedFetch(origin+'/api/state')).json();
  assert.equal(state.countdown.endAt,deadline);
  const post=async extra=>{
   const response=await authorizedFetch(origin+'/api/action',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({channel:'pause',revision:state.revision,...extra})});
   const data=await response.json();assert.equal(response.status,200,JSON.stringify(data));state=data;return data;
  };
  for(const action of [{type:'take'},{type:'blackout'},{type:'blackout'},{type:'take',channel:'ingame'}]){
   await post(action);assert.equal(state.countdown.endAt,deadline);
  }
  await post({type:'timer',command:'pause',channel:'studio'});
  assert.equal(state.countdown.endAt,null);assert.ok(state.countdown.remaining<=120&&state.countdown.remaining>110);
  const abort=new AbortController(),events=await authorizedFetch(origin+'/api/events',{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])});
  const reader=events.body.getReader(),message=sseMessages(reader);await message();
  await post({type:'timer',command:'set',seconds:83,channel:'interview'});
  assert.deepEqual((await message()).countdown,{duration:83,remaining:83,endAt:null});
  await reader.cancel();abort.abort();
  await post({type:'timer',command:'start'});const editedDeadline=state.countdown.endAt;
  assert.ok(editedDeadline>Date.now()+80000&&editedDeadline<=Date.now()+84000);
  await post({type:'take'});assert.equal(state.countdown.endAt,editedDeadline);
  await stop(running.child);running=await start(dir);origin=running.origin;
  state=await(await authorizedFetch(origin+'/api/state')).json();assert.equal(state.countdown.endAt,editedDeadline);
  await post({type:'timer',command:'reset'});
  assert.deepEqual(state.countdown,{duration:83,remaining:83,endAt:null});
 }finally{
  if(running&&running.child.exitCode===null)await stop(running.child);
  const absolute=resolve(dir);assert.ok(absolute.startsWith(resolve(tmpdir())+sep)&&absolute.split(sep).at(-1).startsWith('shark-countdown-'));
  await rm(absolute,{recursive:true,force:true});
 }
});

test('Series results reach the HUD immediately, follow team identities, advance draft and survive restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shark-series-'));let running;
 try{
  const cfg=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
  const league=parseLeague(JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url))),cfg);
  await writeFile(join(dir,'league-'+cfg.id+'.json'),JSON.stringify(league));running=await start(dir);let {origin}=running;
  const post=async(path,data)=>{const response=await authorizedFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(data)});return {status:response.status,data:await response.json()};};
  let state=await(await authorizedFetch(origin+'/api/state')).json();
  let response=await post('/api/setup',{leagueId:cfg.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=1',format:'BO5',revision:state.revision});
  assert.equal(response.status,200,JSON.stringify(response.data));state=response.data;assert.equal(state.setup.series.format,'BO3');
  const originalProgram=structuredClone(state.program),oldPause=structuredClone(state.preview.pause),blueId=state.setup.lol.blue.id,redId=state.setup.lol.red.id;
  const act=async(type,extra={})=>{const response=await post('/api/action',{type,channel:'studio',revision:state.revision,...extra});assert.equal(response.status,200,JSON.stringify(response.data));state=response.data;return state;};
  const live=async()=>(await(await authorizedFetch(origin+'/api/lol/state')).json()).context;
  assert.equal((await post('/api/action',{type:'series-result',channel:'studio',revision:state.revision,game:1,winnerTeamId:'foreign-team'})).status,400);
  assert.equal((await post('/api/action',{type:'series-result',channel:'studio',revision:0,game:1,winnerTeamId:blueId})).status,409);
  const abort=new AbortController(),events=await authorizedFetch(origin+'/api/lol/events',{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])});
  const reader=events.body.getReader(),message=sseMessages(reader);
  try{
   await message();await act('series-result',{game:1,winnerTeamId:blueId});
   const pushed=(await message()).context;assert.equal(pushed.blue.score,1);assert.equal(pushed.red.score,0);
  }finally{await reader.cancel();abort.abort();}
  await act('series-result',{game:1,winnerTeamId:blueId});assert.equal((await live()).blue.score,1);
  await act('stage',{channel:'pause',scene:oldPause});assert.equal(state.preview.pause.league.match.score1,1);assert.equal((await live()).blue.score,1);
  await act('stage',{scene:{...state.preview.studio,swapSides:true}});
  assert.equal((await live()).red.id,blueId);assert.equal((await live()).red.score,1);
  await act('series-result',{game:1,winnerTeamId:redId});assert.equal((await live()).blue.score,1);assert.equal((await live()).red.score,0);
  await act('series-result',{game:1,winnerTeamId:null});assert.equal((await live()).blue.score,0);
  await act('series-result',{game:1,winnerTeamId:blueId});
  await act('series-game',{game:2});assert.equal(state.setup.game,2);assert.equal((await live()).game,2);
  const bridgeConfig=await(await authorizedFetch(origin+'/api/bridge-config',{headers:{Authorization:`Bearer ${bridge}`}})).json();assert.equal(bridgeConfig.game,2);
  assert.ok(state.preview.studio.bluePicks.every(value=>value===''));assert.match(state.setup.draftUrl,/game=2/);
  await act('series-result',{game:2,winnerTeamId:blueId});assert.equal((await live()).red.score,2);
  assert.equal((await post('/api/action',{type:'series-result',channel:'studio',revision:state.revision,game:3,winnerTeamId:redId})).status,400);
  assert.deepEqual(state.program,originalProgram);
  await stop(running.child);running=await start(dir);origin=running.origin;
  assert.equal((await live()).red.score,2);state=await(await authorizedFetch(origin+'/api/state')).json();assert.equal(state.setup.series.results['2'],blueId);
 }finally{if(running&&running.child.exitCode===null)await stop(running.child);assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep+'shark-series-'));await rm(dir,{recursive:true,force:true});}
});

test('Setup requires a missing Sheet format and preserves the manual BO5 when staging graphics',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shark-series-format-'));let running;
 try{
  const cfg=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
  const league=parseLeague(JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url))),cfg);
  league.matches.find(match=>match.id==='row-4').format='';
  await writeFile(join(dir,'league-'+cfg.id+'.json'),JSON.stringify(league));running=await start(dir);const {origin}=running;
  const post=async(path,data)=>{const response=await authorizedFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(data)});return {status:response.status,data:await response.json()};};
  const request={leagueId:cfg.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=1',revision:0};
  const missing=await post('/api/setup',request);assert.equal(missing.status,400);assert.match(missing.data.error,/format|BO/i);
  const selected=await post('/api/setup',{...request,format:'BO5'});assert.equal(selected.status,200,JSON.stringify(selected.data));
  let state=selected.data;assert.equal(state.setup.series.format,'BO5');assert.equal(state.setup.series.formatSource,'manual');
  const staged=await post('/api/action',{type:'stage',channel:'studio',revision:state.revision,scene:{...state.preview.studio,graphic:'match'}});
  assert.equal(staged.status,200,JSON.stringify(staged.data));state=staged.data;
  assert.equal(state.preview.studio.league.match.format,'BO5');assert.equal(state.setup.lol.format,'BO5');
  const resaved=await post('/api/setup',{...request,revision:state.revision,format:'BO5'});assert.equal(resaved.status,200);assert.equal(resaved.data.setup.lol.format,'BO5');
 }finally{if(running&&running.child.exitCode===null)await stop(running.child);assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep+'shark-series-format-'));await rm(dir,{recursive:true,force:true});}
});
test('HTTP auth, SSE, preview/program, bridge room gating, persistence and source delivery',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'shark-test-'));let running;
 try{
  running=await start(dir);let {origin}=running;
  const get=path=>authorizedFetch(origin+path);
  const post=(path,b,key=token,headers={})=>authorizedFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`,...headers},body:JSON.stringify(b)});
  assert.equal((await get('/')).status,200);for(const c of ['pause','studio','ingame','interview'])assert.equal((await get('/output/'+c)).status,200);
  assert.equal((await get('/assets/01-Starting-Soon.png')).status,200);
  assert.equal((await post('/api/action',{},'wrong')).status,401);
  assert.equal((await post('/api/action',{},token,{Origin:'https://evil.example'})).status,403);
  const abort=new AbortController(),sse=await authorizedFetch(origin+'/api/events',{signal:abort.signal});const reader=sse.body.getReader();assert.match(new TextDecoder().decode((await reader.read()).value),/data:/);abort.abort();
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
  const post=async(path,b,key=token)=>{const r=await authorizedFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify(b)});return {status:r.status,data:await r.json()};};
  const initial=await(await authorizedFetch(origin+'/api/state')).json();
  const abort=new AbortController();let setup,context;
  const events=await authorizedFetch(origin+'/api/lol/events',{headers:{Origin:'http://localhost:1349'},signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])});
  assert.equal(events.status,200);assert.equal(events.headers.get('access-control-allow-origin'),'http://localhost:1349');
  const reader=events.body.getReader(),message=sseMessages(reader);
  try{
   assert.equal((await message()).context,null);
   setup=await post('/api/setup',{leagueId:cfg.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=1',revision:initial.revision,interval:10});
   assert.equal(setup.status,200);assert.deepEqual(setup.data.program,initial.program);
   context=(await message()).context;
   assert.equal(context.blue.name,'Bikuben');assert.equal(context.red.name,'Abyssalis DK');assert.equal(context.game,1);
  }finally{await reader.cancel();abort.abort();}
  assert.deepEqual((await(await authorizedFetch(origin+'/api/lol/state')).json()).context,context);
  await stop(running.child);running=await start(dir);origin=running.origin;
  assert.deepEqual((await(await authorizedFetch(origin+'/api/lol/state')).json()).context,context);
  assert.deepEqual((await(await authorizedFetch(origin+'/api/state')).json()).program,initial.program);
  // An old state file has Setup and preview but no dedicated HUD snapshot.
  await stop(running.child);
  const legacy=JSON.parse(readFileSync(join(dir,'state.json'),'utf8'));delete legacy.setup.lol;
  await writeFile(join(dir,'state.json'),JSON.stringify(legacy));running=await start(dir);origin=running.origin;
  assert.deepEqual((await(await authorizedFetch(origin+'/api/lol/state')).json()).context,context);
  assert.ok(JSON.parse(readFileSync(join(dir,'state.json'),'utf8')).setup.lol);
  assert.equal((await authorizedFetch(origin+'/api/bridge-config')).status,401);
  const bc=await(await authorizedFetch(origin+'/api/bridge-config',{headers:{Authorization:`Bearer ${bridge}`}})).json();assert.deepEqual(bc,{room:'X3MGLG_S',game:1});
  const fields={team1:'Team 1',team2:'Team 2',phase:'PICK',bluePicks:['Aatrox','','','',''],redPicks:Array(5).fill(''),blueBans:Array(5).fill(''),redBans:Array(5).fill('')};
  await post('/api/bridge',{room:bc.room,game:1,data:fields},bridge);let s=await(await authorizedFetch(origin+'/api/state')).json();assert.equal(s.preview.studio.team1,'Bikuben');assert.equal(s.preview.studio.bluePicks[0],'Aatrox');assert.notEqual(s.program.studio.bluePicks[0],'Aatrox');
  const scored=await post('/api/action',{type:'stage',channel:'studio',revision:s.revision,scene:{...s.preview.studio,score1:1,score2:0,game:2}});assert.equal(scored.status,200);s=scored.data;
  let live=(await(await authorizedFetch(origin+'/api/lol/state')).json()).context;
  assert.equal(live.blue.score,1);assert.equal(live.red.score,0);assert.equal(live.game,2);assert.deepEqual(s.program.studio,initial.program.studio);
  const swapped=await post('/api/action',{type:'stage',channel:'studio',revision:s.revision,scene:{...s.preview.studio,swapSides:true}});assert.equal(swapped.data.preview.studio.team1,'Abyssalis DK');assert.equal(swapped.data.preview.studio.league.team1.name,'Abyssalis DK');
  live=(await(await authorizedFetch(origin+'/api/lol/state')).json()).context;
  assert.equal(live.blue.name,'Abyssalis DK');assert.equal(live.blue.score,0);assert.equal(live.red.score,1);
  const clear=await post('/api/action',{type:'stage',channel:'studio',revision:swapped.data.revision,scene:{...swapped.data.preview.studio,graphic:'clear'}});
  assert.deepEqual((await(await authorizedFetch(origin+'/api/lol/state')).json()).context,live);
  const unswapped=await post('/api/action',{type:'stage',channel:'studio',revision:clear.data.revision,scene:{...clear.data.preview.studio,swapSides:false}});
  live=(await(await authorizedFetch(origin+'/api/lol/state')).json()).context;
  assert.equal(live.blue.name,'Bikuben');assert.equal(live.blue.score,1);assert.equal(live.red.score,0);
  const blacked=await post('/api/action',{type:'blackout',channel:'studio',revision:unswapped.data.revision});
  assert.deepEqual((await(await authorizedFetch(origin+'/api/lol/state')).json()).context,live);
  assert.equal((await post('/api/worker-status',{status:'blocked'},'wrong')).status,401);
  const before=blacked.data,key=before.preview.interview.players[0].key;
  assert.equal(before.preview.interview.players.length,2);
  const rejected=await post('/api/action',{type:'stage',channel:'interview',revision:before.revision,scene:{playerKey:'unrelated-team:0'}});assert.equal(rejected.status,400);
  const interview=await post('/api/action',{type:'stage',channel:'interview',revision:before.revision,scene:{playerKey:key,player:{name:'Forged'}}});assert.equal(interview.status,200);assert.notEqual(interview.data.preview.interview.player.name,'Forged');assert.equal(interview.data.program.interview.player,null);
  const taken=await post('/api/action',{type:'take',channel:'interview',revision:interview.data.revision});assert.equal(taken.data.program.interview.playerKey,key);assert.deepEqual(taken.data.program.pause,before.program.pause);assert.deepEqual(taken.data.program.studio,before.program.studio);
  const reset=await post('/api/setup',{leagueId:cfg.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=1',revision:taken.data.revision,interval:10});assert.equal(reset.data.preview.interview.player,null);assert.equal(reset.data.program.interview.playerKey,key);

 }finally{if(running&&running.child.exitCode===null)await stop(running.child);await rm(dir,{recursive:true,force:true});}
});
