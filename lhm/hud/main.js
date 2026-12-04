import io from 'socket.io-client';
import {hudIdentity,serverOrigin,teamStats} from './model.js';
import {renderHud} from './render.js';
import {createHudView} from './view.js';
import {createObjectiveTracker} from './objective-events.js';
const query=new URLSearchParams(location.search),root=document.querySelector('#hud');
const updateHud=createHudView(root);
const objectiveTracker=createObjectiveTracker(),objectiveKinds=['dragons','barons','heralds','grubs','towers'];
const objectiveChannels={blue:{active:null,pending:[],timer:null},red:{active:null,pending:[],timer:null}};
const objectiveDuration=4200;
let settings={},context=null,telemetry=null,receivedAt=0,metadataAt=0,server='',metadataEvents=null,lastHTML='',stopped=false,poll;
let objectiveKey='',objectiveVisible=false,objectiveFrame=null;
const lhmOrigin=new URL(location.origin);if(query.get('port'))lhmOrigin.port=query.get('port');
const addonOrigin=new URL(location.origin);addonOrigin.port=query.get('addonPort')||'1350';
const socket=io(lhmOrigin.origin,{reconnection:true});
const id=hudIdentity(location.pathname);
socket.on('readyToRegister',()=>socket.emit('register',id.name,id.isDev,'leagueoflegends'));
socket.on('connect',()=>socket.emit('started'));
socket.on('refreshHUD',()=>location.reload());
socket.on('hud_config',data=>{settings=data?.shark||{};connectMetadata(settings.server_url||query.get('server')||'http://127.0.0.1:3000');render();});
socket.on('hud_action',data=>{if(data.action==='scoreboard')settings.scoreboard=data.data==='show';if(data.action==='hide')settings.hidden=data.data==='show';render();});
socket.on('keybindAction',action=>{if(action==='scoreboard'){settings.scoreboard=!settings.scoreboard;render();}});
function connectMetadata(value){
 let next;try{next=serverOrigin(value);}catch{return;}
 if(next===server&&metadataEvents)return;server=next;context=null;metadataAt=0;metadataEvents?.close();
 syncObjectiveState();
 metadataEvents=new EventSource(server+'/api/lol/events');
 metadataEvents.onmessage=e=>{try{const data=JSON.parse(e.data);if(data.schema!==1)return;context=data.context;metadataAt=Date.now();render();}catch{}};
}
function clearObjectiveEvents(){
 for(const channel of Object.values(objectiveChannels)){
  clearTimeout(channel.timer);channel.timer=null;channel.active=null;channel.pending=[];
 }
}
function resetObjectives(){clearObjectiveEvents();objectiveTracker.reset();objectiveFrame=null;}
function syncObjectiveState(){
 const key=context?JSON.stringify([context.id,context.game,context.blue?.id,context.red?.id]):'';
 const visible=!!context&&!stopped&&!settings.hidden&&!settings.draft&&query.get('variant')!=='draft'&&telemetry?.status==='IN_PROGRESS';
 if(key!==objectiveKey||visible!==objectiveVisible){resetObjectives();objectiveKey=key;objectiveVisible=visible;}
 if(!visible)clearObjectiveEvents();
}
function advanceObjective(side){
 const channel=objectiveChannels[side];
 clearTimeout(channel.timer);channel.timer=null;
 channel.active=channel.pending.shift()||null;
 if(channel.active)channel.timer=setTimeout(()=>{
  if(stopped||!objectiveVisible){clearObjectiveEvents();return;}
  advanceObjective(side);render();
 },objectiveDuration);
}
function updateObjectiveEvents(frame,now){
 syncObjectiveState();
 if(frame.status!=='IN_PROGRESS'){objectiveTracker.reset();objectiveFrame=null;return;}
 const current={now,gameTime:frame.game.gameTime,counts:Object.fromEntries(['blue','red'].map(side=>[side,teamStats(frame.statistics,side)]))};
 if(objectiveFrame){
  const wallDelta=now-objectiveFrame.now,gameDelta=current.gameTime-objectiveFrame.gameTime;
  const rollback=['blue','red'].some(side=>objectiveKinds.some(kind=>{
   const before=objectiveFrame.counts[side][kind],after=current.counts[side][kind];
   return Number.isSafeInteger(before)&&Number.isSafeInteger(after)&&after<before;
  }));
  // Clear a currently displayed announcement as well as tracker history on seek,
  // reset or reconnect. No queued objective survives into a different timeline.
  if(wallDelta<0||wallDelta>8000||gameDelta<0||gameDelta>wallDelta/1000*4+5||rollback)resetObjectives();
 }
 objectiveFrame=current;
 const detected=objectiveTracker.update({context,telemetry:frame,now});
 if(!objectiveVisible)return;
 for(const event of detected){
  const channel=objectiveChannels[event.side];
  if(!channel||channel.active?.id===event.id||channel.pending.some(item=>item.id===event.id))continue;
  channel.pending.push(event);
  if(channel.pending.length>3)channel.pending.shift();
  if(!channel.active)advanceObjective(event.side);
 }
}
async function get(path){const r=await fetch(new URL('/api/'+path,addonOrigin),{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('LHM '+r.status);return r.json();}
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
  updateObjectiveEvents(telemetry,receivedAt);
 }catch{
  // Preserve the last complete game frame, but never announce objectives recovered
  // after a failed poll as though they happened during the next fresh update.
  resetObjectives();
 }
 finally{if(!stopped){render();poll=setTimeout(tick,250);}}
}
function render(){syncObjectiveState();const stale=Date.now()-receivedAt>5000||Date.now()-metadataAt>15000;const events=Object.values(objectiveChannels).map(channel=>channel.active).filter(Boolean);const html=renderHud({context,telemetry,server,settings,stale,variant:query.get('variant')||'',events});if(html!==lastHTML){updateHud(html);lastHTML=html;}root.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',render);addEventListener('pagehide',()=>{stopped=true;clearTimeout(poll);resetObjectives();metadataEvents?.close();socket.close();});
connectMetadata(query.get('server')||'http://127.0.0.1:3000');tick();
