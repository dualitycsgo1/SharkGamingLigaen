chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message.type==='configure-control'&&sender.tab&&sender.frameId===0){
  (async()=>{const server=new URL(sender.url).origin;if(!await chrome.permissions.contains({origins:[server+'/*']}))throw Error('Giv serveradressen adgang i udvidelsens popup');const response=await fetch(server+'/api/bridge-config',{headers:{Authorization:`Bearer ${message.key}`},signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('Serveren afviste tilkoblingen');const config=await response.json();await chrome.storage.local.set({server,key:message.key,room:config.room,game:config.game,enabled:true,status:'Automatisk tilkoblet'});return {ok:true};})().then(reply).catch(e=>reply({ok:false,error:e.message}));return true;
 }
 if(message.type!=='draft'||!sender.tab||!sender.url?.startsWith('https://drafter.lol/draft/'))return;
 const observedAt=performance.now();
 (async()=>{
  const {server='http://127.0.0.1:3000',key,room,game=1,enabled=false}=await chrome.storage.local.get(['server','key','room','game','enabled']);
  if(!enabled||!key)return {ignored:true};
  const cfg=await fetch(server+'/api/bridge-config',{headers:{Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(5000)});if(!cfg.ok)throw Error('Tilkobl bridge igen');const current=await cfg.json();const selectedRoom=current.room||room,selectedGame=current.room?current.game:game;
  if(message.payload.room!==selectedRoom||message.payload.game!==selectedGame)return {ignored:true};
  // Configuration/storage may be slow. Never re-stamp an expired DOM sample as
  // fresh server data; the next content-script heartbeat will read the DOM again.
  const timeLeft=5000-(performance.now()-observedAt);
  if(!Number.isFinite(timeLeft)||timeLeft<=0||timeLeft>5000){await chrome.storage.local.set({status:'Afventer friske draft-data'});return {ignored:true,stale:true};}
  const response=await fetch(server+'/api/bridge',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify(message.payload),signal:AbortSignal.timeout(Math.max(1,Math.floor(timeLeft)))});
  if(!response.ok)throw Error(`Server svarede ${response.status}`);
  await chrome.storage.local.set({status:'Forbundet',lastSent:Date.now()});return {ok:true};
 })().then(reply).catch(async e=>{await chrome.storage.local.set({status:e.message});reply({error:e.message});});return true;
});
