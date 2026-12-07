const normalize=value=>typeof value==='string'?value.trim().normalize('NFC').toLocaleLowerCase('en-US'):'';
const identity=player=>normalize(player?.riotId||(player?.riotIdGameName?`${player.riotIdGameName}${player.riotIdTagLine?'#'+player.riotIdTagLine:''}`:player?.summonerName));
const side=player=>['ORDER','blue'].includes(player?.team)?'blue':['CHAOS','red'].includes(player?.team)?'red':null;
const validScore=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const fields=['kills','deaths','assists','creepScore','wardScore'];

function creepScore(original,ocr,telemetryFresh){
 // Riot deliberately floors live-client CS to tens. LHM already reads exact CS
 // while the native scoreboard is visible. Its cache has no per-stat timestamp
 // and may be zero, stale or misread even when /players itself is fresh.
 // Only refine a confirmed Riot bucket; never extrapolate or trust OCR alone.
 const exact=validScore(ocr);
 return telemetryFresh&&original!==null&&original%10===0&&exact!==null&&
  exact>=original&&exact-original<10?exact:original;
}

function inventory(items){
 if(!Array.isArray(items)||items.length!==7)return null;
 const slots=Array(7).fill(null);
 for(let slot=0;slot<7;slot++){
  const item=items[slot];
  if(item===null)continue;
  if(!item||typeof item!=='object'||Array.isArray(item)||item.slot!==slot||
   !Number.isInteger(item.itemID)||item.itemID<1||item.itemID>2147483647||
   !Number.isInteger(item.count)||item.count<0||item.count>65535)return null;
  slots[slot]={itemID:item.itemID,slot,count:item.count};
 }
 return slots;
}

// LHM's OCR enrichment can overwrite valid Riot scores with initial zeros.
// Join the original scores by identity, side and champion, never array position.
// A stale, mismatched or unavailable original frame must stay unknown.
export function withLivePlayerStats(telemetry,snapshot,{now=Date.now(),receivedAt=0,telemetryReceivedAt=0}={}){
 if(!telemetry||!Array.isArray(telemetry.players))return telemetry;
 const age=now-receivedAt;
 const telemetryAge=now-telemetryReceivedAt;
 const telemetryFresh=Number.isFinite(telemetryReceivedAt)&&telemetryReceivedAt>0&&Number.isFinite(telemetryAge)&&telemetryAge>=0&&telemetryAge<=2500;
 const fresh=snapshot?.schema===1&&Number.isFinite(age)&&age>=0&&age<=2500&&Number.isFinite(telemetry.game?.gameTime)&&Number.isFinite(snapshot.gameTime)&&Math.abs(telemetry.game.gameTime-snapshot.gameTime)<=3&&Array.isArray(snapshot.players)&&snapshot.players.length<=10;
 const source=fresh?snapshot.players.filter(player=>player&&typeof player==='object'&&!Array.isArray(player)):[];
 const players=telemetry.players.map(player=>{
  const name=identity(player),team=side(player),champion=normalize(player?.championName);
  let matches=name&&team?source.filter(candidate=>identity(candidate)===name&&side(candidate)===team):[];
  if(!matches.length&&name&&!name.includes('#')){
   const base=value=>identity(value).split('#')[0];
   if(telemetry.players.filter(candidate=>base(candidate)===name).length===1)matches=source.filter(candidate=>base(candidate)===name&&side(candidate)===team);
  }
  const match=matches.length===1&&champion&&normalize(matches[0].championName)===champion?matches[0]:null;
  const scores=Object.fromEntries(fields.map(field=>[field,validScore(match?.scores?.[field])]));
  scores.creepScore=creepScore(scores.creepScore,player?.scores?.creepScore,telemetryFresh);
  // Never reuse the addon's inventory when the authoritative frame expires or
  // an older helper omits items. Purchases, sales and slot moves replace it fully.
  return {...player,scores,items:inventory(match?.items)};
 });
 return {...telemetry,players};
}
