import {request as httpsRequest} from 'node:https';

const LIVE_CLIENT_URL='https://127.0.0.1:2999/liveclientdata/allgamedata';
const MAX_BYTES=2*1024*1024;
const TIMEOUT_MS=1000;
const CACHE_MS=250;
const scoreFields=['kills','deaths','assists','creepScore','wardScore'];
const identityFields=['riotId','riotIdGameName','riotIdTagLine','summonerName','championName'];
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

// Riot's local Live Client uses a self-signed certificate. This exception is
// confined to this fixed loopback request; redirects are never followed.
export function fetchLiveClientData({request=httpsRequest}={}){
 return new Promise((resolve,reject)=>{
  let req,settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value);};
  const fail=message=>{finish(Error(message));req?.destroy();};
  const timer=setTimeout(()=>fail('LoL Live Client timed out'),TIMEOUT_MS);
  try{
   req=request(new URL(LIVE_CLIENT_URL),{method:'GET',rejectUnauthorized:false,timeout:TIMEOUT_MS,headers:{Accept:'application/json'}},res=>{
    if(res.statusCode!==200){res.resume();fail('LoL Live Client is unavailable');return;}
    const length=Number(res.headers['content-length']);
    if(Number.isFinite(length)&&length>MAX_BYTES){res.destroy();fail('LoL Live Client response is too large');return;}
    const chunks=[];let bytes=0;
    res.on('data',chunk=>{
     if(settled)return;
     bytes+=Buffer.byteLength(chunk);
     if(bytes>MAX_BYTES){res.destroy();fail('LoL Live Client response is too large');return;}
     chunks.push(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));
    });
    res.on('aborted',()=>fail('LoL Live Client response was interrupted'));
    res.on('error',()=>fail('LoL Live Client response failed'));
    res.on('end',()=>{
     if(settled)return;
     try{finish(null,JSON.parse(Buffer.concat(chunks).toString('utf8')));}
     catch{fail('LoL Live Client returned invalid JSON');}
    });
   });
   req.on('error',()=>fail('LoL Live Client is unavailable'));
   req.on('timeout',()=>fail('LoL Live Client timed out'));
   req.end();
  }catch{fail('LoL Live Client is unavailable');}
 });
}

// Riot returns occupied slots, not a positional array. Preserve six inventory
// slots plus the trinket; null inventory means unknown, seven nulls means empty.
// Ambiguous/malformed inventories must never erase known items as an empty bag.
function playerItems(items){
 if(!Array.isArray(items)||items.length>7)return null;
 const slots=Array(7).fill(null),seen=new Set();
 for(const item of items){
  if(!object(item)||!Number.isInteger(item.slot)||item.slot<0||item.slot>6||seen.has(item.slot)||
   !Number.isInteger(item.itemID)||item.itemID<1||item.itemID>2147483647||
   !Number.isInteger(item.count)||item.count<0||item.count>65535)return null;
  seen.add(item.slot);
  slots[item.slot]={itemID:item.itemID,slot:item.slot,count:item.count};
 }
 return slots;
}

function playerStats(data,receivedAt){
 const gameTime=data?.gameData?.gameTime;
 if(!Number.isFinite(gameTime)||gameTime<0||!Array.isArray(data?.allPlayers)||data.allPlayers.length>10)throw Error('Invalid LoL Live Client data');
 const players=data.allPlayers.map(player=>{
  if(!object(player)||!['ORDER','CHAOS'].includes(player.team))throw Error('Invalid LoL Live Client player');
  const result={};
  for(const key of identityFields)result[key]=typeof player[key]==='string'&&player[key].length<=200?player[key]:null;
  // Match the addon's correction when Riot reports Neeko's disguise as her champion.
  if(typeof player.rawSkinName==='string'&&player.rawSkinName.includes('_Neeko_'))result.championName='Neeko';
  if(!result.riotId&&!result.riotIdGameName&&!result.summonerName)throw Error('Missing LoL Live Client player identity');
  result.team=player.team;result.scores={};
  for(const key of scoreFields){const value=player.scores?.[key];result.scores[key]=Number.isSafeInteger(value)&&value>=0?value:null;}
  result.items=playerItems(player.items);
  return result;
 });
 return {schema:1,gameTime,players,receivedAt};
}

// A failed refresh never falls back to an old game's telemetry.
export function createLiveClientStatsGetter({fetchData=fetchLiveClientData,now=Date.now}={}){
 let cached=null,pending=null;
 return function readStats(){
  const time=now();
  if(cached&&time>=cached.receivedAt&&time-cached.receivedAt<CACHE_MS)return Promise.resolve(cached);
  if(pending)return pending;
  pending=Promise.resolve().then(fetchData).then(data=>{
   cached=playerStats(data,now());return cached;
  }).catch(error=>{cached=null;throw error;}).finally(()=>{pending=null;});
  return pending;
 };
}
