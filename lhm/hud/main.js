import io from 'socket.io-client';
import {hudIdentity,serverOrigin} from './model.js';
import {renderHud} from './render.js';
const query=new URLSearchParams(location.search),root=document.querySelector('#hud');
let settings={},context=null,telemetry=null,receivedAt=0,metadataAt=0,server='',events=null,lastHTML='',stopped=false,poll;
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
 if(next===server&&events)return;server=next;context=null;metadataAt=0;events?.close();
 events=new EventSource(server+'/api/lol/events');
 events.onmessage=e=>{try{const data=JSON.parse(e.data);if(data.schema!==1)return;context=data.context;metadataAt=Date.now();render();}catch{}};
}
async function get(path){const r=await fetch(new URL('/api/'+path,addonOrigin),{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('LHM '+r.status);return r.json();}
async function tick(){
 try{
  const {status}=await get('status');
  if(!['AWAITING','CHAMP_SELECT','IN_PROGRESS','ENDED','ERROR'].includes(status))throw Error('Unknown LHM status');
  if(status==='IN_PROGRESS'){
   const [game,statistics,players]=await Promise.all([get('game'),get('statistics'),get('players')]);
   if(!Array.isArray(players)||players.length>10||!Number.isFinite(game.gameTime))throw Error('Invalid LHM frame');
   telemetry={status,game,statistics,players};
  }else if(status==='CHAMP_SELECT'){
   const picks=await get('picks');
   if(!Array.isArray(picks.myTeam)||!Array.isArray(picks.theirTeam))throw Error('Invalid draft frame');
   telemetry={status,picks,players:[],game:null,statistics:null};
  }else telemetry={status,game:null,statistics:null,players:[]};
  receivedAt=Date.now();
 }catch{/* Preserve the last complete game frame; never substitute fabricated zeros. */}
 finally{render();if(!stopped)poll=setTimeout(tick,250);}
}
function render(){const stale=Date.now()-receivedAt>5000||Date.now()-metadataAt>15000;const html=renderHud({context,telemetry,server,settings,stale,variant:query.get('variant')||''});if(html!==lastHTML){root.innerHTML=html;lastHTML=html;}root.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',render);addEventListener('pagehide',()=>{stopped=true;clearTimeout(poll);events?.close();socket.close();});
connectMetadata(query.get('server')||'http://127.0.0.1:3000');tick();
