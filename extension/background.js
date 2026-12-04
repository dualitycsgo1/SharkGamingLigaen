chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message.type!=='draft'||!sender.tab||!sender.url?.startsWith('https://drafter.lol/draft/'))return;
 (async()=>{
  const {server='http://127.0.0.1:3000',key,room,game=1,enabled=false}=await chrome.storage.local.get(['server','key','room','game','enabled']);
  if(!enabled||!key||message.payload.room!==room||message.payload.game!==game)return {ignored:true};
  const response=await fetch(server+'/api/bridge',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify(message.payload),signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error(`Server svarede ${response.status}`);
  await chrome.storage.local.set({status:'Forbundet',lastSent:Date.now()});return {ok:true};
 })().then(reply).catch(async e=>{await chrome.storage.local.set({status:e.message});reply({error:e.message});});return true;
});
