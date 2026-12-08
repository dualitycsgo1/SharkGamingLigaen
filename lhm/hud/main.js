import io from 'socket.io-client';
import {hudIdentity,serverOrigin} from './model.js';
import {renderHud} from './render.js';
import {createHudView} from './view.js';
import {createObjectiveTracker} from './objective-events.js';
import {createObjectiveQueue} from './objective-queue.js';
import {withLivePlayerStats} from './player-stats.js';
import {createHudControls} from './controls.js';
import {createObjectiveTimerTracker} from './objective-timers.js';
import {hudFreshness} from './freshness.js';
import {createDraftLockMotion,createDraftObservationGate} from '../../public/draft-motion.js';
import {createLhmDraftObservation} from './draft-state.js';
const query=new URLSearchParams(location.search),root=document.querySelector('#hud');
const updateHud=createHudView(root);
const draftMotion=createDraftLockMotion(root);
const draftObservation=createLhmDraftObservation(),draftObservationGate=createDraftObservationGate();
let draftObservedAt=0;
let draftDataReady=false;
const objectiveTracker=createObjectiveTracker();
const objectiveQueue=createObjectiveQueue({onChange:()=>{if(!stopped)render();}});
const controls=createHudControls();
const objectiveTimerTracker=createObjectiveTimerTracker();
let settings=controls.getSettings(),context=null,telemetry=null,receivedAt=0,metadataAt=0,server='',metadataEvents=null,lastHTML='',stopped=false,poll;
let objectiveKey='',objectiveVisible=false,objectiveFrame=null;
let playerStats=null,playerStatsAt=0,playerStatsServer='',statsPoll;
const lhmOrigin=new URL(location.origin);if(query.get('port'))lhmOrigin.port=query.get('port');
const addonOrigin=new URL(location.origin);addonOrigin.port=query.get('addonPort')||'1350';
const socket=io(lhmOrigin.origin,{reconnection:true});
const id=hudIdentity(location.pathname);
socket.on('readyToRegister',()=>socket.emit('register',id.name,id.isDev,'leagueoflegends'));
socket.on('connect',()=>socket.emit('started'));
socket.on('refreshHUD',()=>location.reload());
socket.on('hud_config',data=>{settings=controls.applyConfig(data?.shark);connectMetadata(settings.server_url||query.get('server')||'http://127.0.0.1:3000');render();});
socket.on('hud_action',data=>{if(controls.applyAction(data?.action,data?.data)){settings=controls.getSettings();render();}});
socket.on('keybindAction',action=>{if(controls.toggle(action)){settings=controls.getSettings();render();}});
function connectMetadata(value){
 let next;try{next=serverOrigin(value);}catch{return;}
 if(next===server&&metadataEvents)return;server=next;context=null;metadataAt=0;metadataEvents?.close();
 syncObjectiveState();
 metadataEvents=new EventSource(server+'/api/lol/events');
 metadataEvents.onmessage=e=>{try{const data=JSON.parse(e.data);if(data.schema!==1)return;context=data.context;metadataAt=Date.now();render();}catch{}};
}
function resetObjectives(hard=false){objectiveQueue.clear();hard?objectiveTracker.reset():objectiveTracker.suspend();objectiveFrame=null;}
function syncObjectiveState(){
 const key=context?JSON.stringify([context.id,context.game,context.blue?.id,context.red?.id]):'';
 const visible=!!context&&!stopped&&!settings.hidden&&!settings.draft&&query.get('variant')!=='draft'&&telemetry?.status==='IN_PROGRESS';
 if(key!==objectiveKey||visible!==objectiveVisible){resetObjectives(key!==objectiveKey);objectiveKey=key;objectiveVisible=visible;}
 if(!visible)objectiveQueue.clear();
}
function updateObjectiveEvents(frame,now){
 syncObjectiveState();
 if(frame.status!=='IN_PROGRESS'){objectiveTracker.suspend();objectiveFrame=null;return;}
 const current={now,gameTime:frame.game.gameTime};
 if(objectiveFrame){
  const wallDelta=now-objectiveFrame.now,gameDelta=current.gameTime-objectiveFrame.gameTime;
  // Only game-clock discontinuities establish a new timeline. OCR counters may
  // dip without a seek; those must never clear the tracker's capture history.
  if(wallDelta>=0&&(gameDelta < -2||gameDelta>wallDelta/1000*4+5))resetObjectives(true);
  else if(wallDelta<0||wallDelta>8000)resetObjectives();
 }
 objectiveFrame=current;
 const detected=objectiveTracker.update({context,telemetry:frame,now});
 if(!objectiveVisible)return;
 objectiveQueue.enqueue(detected);
}
async function get(path){const r=await fetch(new URL('/api/'+path,addonOrigin),{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('LHM '+r.status);return r.json();}
const statsOrigin=()=>serverOrigin(settings.player_stats_url||query.get('statsServer')||'http://127.0.0.1:3000');
async function tickPlayerStats(){
 try{
  const next=statsOrigin();
  if(next!==playerStatsServer){playerStats=null;playerStatsAt=0;playerStatsServer=next;}
  const response=await fetch(next+'/api/lol/player-stats',{signal:AbortSignal.timeout(1500)});
  if(!response.ok)throw Error('Player stats '+response.status);
  const snapshot=await response.json();
  if(next===statsOrigin()){playerStats=snapshot;playerStatsAt=Date.now();}
 }catch{playerStats=null;playerStatsAt=0;}
 finally{if(!stopped){render();statsPoll=setTimeout(tickPlayerStats,500);}}
}
async function tick(){
 try{
  const {status}=await get('status');
  if(!['AWAITING','CHAMP_SELECT','IN_PROGRESS','ENDED','ERROR'].includes(status))throw Error('Unknown LHM status');
  if(status==='IN_PROGRESS'){
   const [game,statistics,players]=await Promise.all([get('game'),get('statistics'),get('players')]);
   if(!Array.isArray(players)||players.length>10||!Number.isFinite(game.gameTime)||!statistics?.blue||!statistics?.red)throw Error('Invalid LHM frame');
   telemetry={status,game,statistics,players};
  }else if(status==='CHAMP_SELECT'){
   const picks=await get('picks');
   if(!Array.isArray(picks.myTeam)||!Array.isArray(picks.theirTeam))throw Error('Invalid draft frame');
   telemetry={status,picks,players:[],game:null,statistics:null};
  }else telemetry={status,game:null,statistics:null,players:[]};
  receivedAt=Date.now();
  if(telemetry.status==='CHAMP_SELECT')draftObservedAt=draftObservation.update(telemetry.picks,receivedAt);
  else{draftObservation.reset();draftObservedAt=0;}
  draftDataReady=true;
  updateObjectiveEvents(telemetry,receivedAt);
 }catch{
  draftDataReady=false;
  // A transient read failure must neither replay a capture nor cut its visible
  // seven-second announcement short. Drop waiting messages and rebase on recovery.
  objectiveTracker.suspend();objectiveQueue.clearPending();
 }
 finally{if(!stopped){render();poll=setTimeout(tick,250);}}
}
function render(){syncObjectiveState();const now=Date.now(),freshness=hudFreshness({now,telemetryAt:receivedAt,metadataAt});const events=objectiveQueue.getActive();const live=withLivePlayerStats(telemetry,playerStats,{now,receivedAt:playerStatsAt,telemetryReceivedAt:receivedAt});const objectiveTimers=objectiveTimerTracker.update({context,telemetry,now,stale:freshness.localStale,schedules:settings.disable_first_spawn_timers!==true});const html=renderHud({context,telemetry:live,server,settings,...freshness,objectiveTimers,telemetryAt:draftObservedAt,variant:query.get('variant')||'',events,now});if(html!==lastHTML){updateHud(html);lastHTML=html;}const observation=draftObservationGate.update({observedAt:draftObservedAt,now,connected:draftDataReady});if(observation.baseline)draftMotion.reset();draftMotion.update({scope:`${context?.id||''}:${context?.game||''}:${telemetry?.picks?.gameId||''}`,active:!!context&&!settings.hidden&&observation.active&&!freshness.localStale&&telemetry?.status==='CHAMP_SELECT'});root.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',render);addEventListener('pagehide',()=>{stopped=true;clearTimeout(poll);clearTimeout(statsPoll);resetObjectives();metadataEvents?.close();socket.close();});
connectMetadata(query.get('server')||'http://127.0.0.1:3000');tick();tickPlayerStats();
