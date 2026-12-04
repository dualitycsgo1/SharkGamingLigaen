const normalize=value=>typeof value==='string'?value.trim().normalize('NFC').toLocaleLowerCase('en-US'):'';
const identity=player=>normalize(player?.riotId||(player?.riotIdGameName?`${player.riotIdGameName}${player.riotIdTagLine?'#'+player.riotIdTagLine:''}`:player?.summonerName));
const side=player=>['ORDER','blue'].includes(player?.team)?'blue':['CHAOS','red'].includes(player?.team)?'red':null;
const validScore=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const fields=['kills','deaths','assists','creepScore','wardScore'];

// LHM's OCR enrichment can overwrite valid Riot scores with initial zeros.
// Join the original scores by identity, side and champion, never array position.
// A stale, mismatched or unavailable original frame must stay unknown.
export function withLivePlayerStats(telemetry,snapshot,{now=Date.now(),receivedAt=0}={}){
 if(!telemetry||!Array.isArray(telemetry.players))return telemetry;
 const age=now-receivedAt;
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
  return {...player,scores};
 });
 return {...telemetry,players};
}
