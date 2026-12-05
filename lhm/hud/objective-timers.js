// LHM's parsePlainTimer adds OCR mm:ss to the current game time. These fields
// are absolute spawn times, not remaining durations. Never advance on wall time:
// the supplied game clock already handles pauses and replay playback speed.
const MAX_GAME_SECONDS=24*60*60;
const MAX_LEAD_SECONDS=60*60;
const gameSeconds=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=MAX_GAME_SECONDS;
const kinds={baron:{label:'BARON',icon:'barons',field:'nextBaronTime'},dragon:{label:'DRAGON',icon:'dragons',field:'nextDragonTime'},grubs:{label:'GRUBS',icon:'grubs'},herald:{label:'HERALD',icon:'heralds'}};
const dragonIcons=new Set(['infernal','mountain','ocean','cloud','hextech','chemtech','elder']);

// Standard 2026 tournament Summoner's Rift profile; not a universal map rule.
// Riot 25.09: Grubs 8:00 (once), Herald 15:00. Riot 26.1: Baron 20:00,
// other epic spawn times unchanged. Dragon's first spawn is 5:00 (Riot 9.23).
// Older replays / alternate queues require schedules:false; OCR still works.
// https://www.leagueoflegends.com/en-us/news/game-updates/patch-25-09-notes/
// https://www.leagueoflegends.com/en-gb/news/game-updates/patch-26-1-notes/
// https://www.leagueoflegends.com/en-us/news/game-updates/patch-9-23-notes/
const firstSpawn={dragon:300,grubs:480,herald:900,baron:1200};
const countFields={dragon:['dragonCount'],grubs:['voidgrubs','grubs'],herald:['heralds'],baron:['barons']};
const standardMap=game=>game?.gameMode==='CLASSIC'&&(game.mapNumber===11||game.mapName==='Map11');

function descriptor(kind,game){
 const result={kind,label:kinds[kind].label,icon:kinds[kind].icon,seconds:null,status:'unknown',source:null,spawnAt:null};
 if(kind==='dragon'&&typeof game.nextDragon==='string'){
  const type=game.nextDragon.toLowerCase().replace(/dragon|drake|[\s_-]/g,'');
  if(dragonIcons.has(type)){result.icon=type;if(type==='elder')result.label='ELDER';}
 }
 return result;
}
function countdown(record,spawnAt,clock,source){
 if(!gameSeconds(spawnAt)||spawnAt<=clock||spawnAt-clock>MAX_LEAD_SECONDS)return record;
 return {...record,spawnAt,seconds:Math.ceil(spawnAt-clock),status:'countdown',source};
}
function alreadyTaken(statistics,kind){
 return ['blue','red'].some(side=>countFields[kind].some(field=>Number.isFinite(statistics?.[side]?.[field])&&statistics[side][field]>0));
}

export function getObjectiveTimers(telemetry,{stale=false,schedules=true}={}){
 const game=telemetry?.game;
 if(telemetry?.status!=='IN_PROGRESS'||!standardMap(game))return [];
 const clock=game.gameTime,valid=!stale&&gameSeconds(clock);
 const timers=['baron','dragon'].map(kind=>{
  let record=descriptor(kind,game);
  if(!valid)return record;
  record=countdown(record,game[kinds[kind].field],clock,'lhm-ocr');
  if(record.status==='unknown'&&schedules&&!alreadyTaken(telemetry.statistics,kind))record=countdown(descriptor(kind,{}),firstSpawn[kind],clock,'schedule');
  return record;
 });
 if(valid&&schedules){
  for(const kind of ['grubs','herald']){
   if(alreadyTaken(telemetry.statistics,kind))continue;
   const record=countdown(descriptor(kind,game),firstSpawn[kind],clock,'schedule');
   if(record.status==='countdown')timers.push(record);
  }
 }
 return timers;
}

const contextKey=context=>context?JSON.stringify([context.id,context.game,context.blue?.id,context.red?.id]):null;

// OCR retains its last target even when recognition stops. After a seek, a
// connection gap or a match change, quarantine unchanged targets until a clear
// new OCR target (or an explicit addon null/reset) is observed. A fixed schedule
// can still be recalculated from the current game clock without old state.
export function createObjectiveTimerTracker(){
 let previous=null,interrupted=false;
 const blocked=new Map();
 function quarantine(game){
  for(const kind of ['baron','dragon']){
   const field=kinds[kind].field,value=game?.[field];
   if(gameSeconds(value))blocked.set(field,value);
  }
 }
 return {
  update({telemetry,context,now=Date.now(),stale=false,schedules=true}={}){
   const game=telemetry?.game,clock=game?.gameTime,key=contextKey(context);
   const fresh=!stale&&telemetry?.status==='IN_PROGRESS'&&standardMap(game)&&gameSeconds(clock)&&Number.isFinite(now);
   if(!fresh){
    if(previous)quarantine(previous.game);
    interrupted=true;
    return getObjectiveTimers(telemetry,{stale:true,schedules});
   }
   const elapsed=previous?(now-previous.now)/1000:0;
   const discontinuity=previous&&(interrupted||(key&&previous.key&&key!==previous.key)||elapsed<0||elapsed>5||clock<previous.clock-1||clock-previous.clock>Math.max(10,elapsed*8+3));
   if(discontinuity)quarantine(previous.game);
   const filtered={...game};
   for(const [field,value]of blocked){
    const current=game[field];
    if(current===null||(gameSeconds(current)&&Math.abs(current-value)>3))blocked.delete(field);
    else filtered[field]=null;
   }
   previous={key:key??previous?.key??null,clock,now,game:{...game}};interrupted=false;
   return getObjectiveTimers({...telemetry,game:filtered},{schedules});
  },
  reset(){previous=null;interrupted=false;blocked.clear();}
 };
}
