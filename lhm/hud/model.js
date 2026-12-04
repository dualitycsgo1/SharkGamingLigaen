const identity=v=>String(v||'').trim().normalize('NFC').toLocaleLowerCase('en-US');
const base=v=>identity(v).split('#')[0];
export const roleId=role=>({TOP:'top',JUNGLE:'jungle',MID:'mid',MIDDLE:'mid',BOT:'bot',BOTTOM:'bot',ADC:'bot',UTILITY:'support',SUPPORT:'support'}[String(role||'').toUpperCase()]||'');
export function pairPlayers(players,context){
 const roster=['blue','red'].flatMap(side=>(context?.[side]?.players||[]).map(p=>({...p,side})));
 const live=Array.isArray(players)?players:[];
 return live.map(p=>{
  const side=['ORDER','blue'].includes(p.team)?'blue':['CHAOS','red'].includes(p.team)?'red':null;
  const name=p.riotId||(p.riotIdGameName?`${p.riotIdGameName}${p.riotIdTagLine?'#'+p.riotIdTagLine:''}`:p.summonerName);
  let matches=roster.filter(r=>r.side===side&&identity(r.inGameName)===identity(name));
  // Legacy API may omit the Riot tag: only use a unique base name on both sides of the join.
  if(matches.length===0&&!String(name).includes('#')){
   const unique=live.filter(x=>base(x.riotId||x.riotIdGameName||x.summonerName)===base(name)).length===1;
   if(unique)matches=roster.filter(r=>r.side===side&&base(r.inGameName)===base(name));
  }
  const matched=matches.length===1?matches[0]:null;
  return {...p,side,tag:matched?.name||p.summonerName||name||'—',role:matched?.role||p.position||'',matched:!!matched};
 });
}
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const dragonRecords=value=>Array.isArray(value?.dragons)?value.dragons:Array.isArray(value?.rawDragons)?value.rawDragons:null;
const objectiveCount=value=>Number.isSafeInteger(value)&&value>=0?value:null;
// The addon's icon OCR may briefly invent or drop a dragon independently of its
// numeric total. An explicit total, including zero or an invalid value, wins.
const dragonCount=value=>Object.hasOwn(value,'dragonCount')?objectiveCount(value.dragonCount):objectiveCount(value.dragons)??dragonRecords(value)?.length??null;
const dragonNames={infernal:'infernal',fire:'infernal',mountain:'mountain',earth:'mountain',ocean:'ocean',water:'ocean',cloud:'cloud',air:'cloud',hextech:'hextech',chemtech:'chemtech',elder:'elder'};
export function dragonTypes(statistics,side){
 return (dragonRecords(statistics?.[side])||[]).map(dragon=>{
  const raw=typeof dragon==='string'?dragon:dragon?.type;
  const name=typeof raw==='string'?raw.toLowerCase().replace(/dragon|drake|[\s_-]/g,''):'';
  return dragonNames[name]||'unknown';
 });
}
export function teamStats(statistics,side){
 const value=statistics?.[side]||{},opponent=statistics?.[side==='blue'?'red':'blue']||{};
 // The public LHM LoL template reports destroyed structures under their owning side.
 return {kills:num(value.kills),gold:num(value.gold),towers:num(opponent.turretsDestroyed),dragons:dragonCount(value),barons:num(value.barons),heralds:num(value.heralds),grubs:num(value.voidgrubs)??num(value.grubs)};
}
export function hudIdentity(path){
 const parts=path.split('/').filter(Boolean),index=parts.findIndex(p=>p==='huds'||p==='huds-variant');
 return {name:index>=0?parts[index+1]:'shark-dev',isDev:index<0};
}
export function serverOrigin(value){const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Ugyldig server-URL');return url.origin;}
