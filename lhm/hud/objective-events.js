import {dragonTypes,teamStats} from './model.js';

const sides=['blue','red'];
const kinds=['dragons','barons','heralds','grubs','towers'];
const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const maxGapMs=8000,maxEventsPerFrame=4;
const emptyCounts=()=>Object.fromEntries(sides.map(side=>[side,Object.fromEntries(kinds.map(kind=>[kind,null]))]));

// Call only for newly received addon frames. No timers and no wall-clock events:
// the first frame after startup, a seek, a disconnect or a new match is a baseline.
// OCR drops and temporary disconnects must never make an old objective new again.
export function createObjectiveTracker(){
 let previous=null,clock=null,ledgerKey=null,highWater=emptyCounts(),sequence=0;
 function suspend(){previous=null;}
 function reset(){suspend();clock=null;ledgerKey=null;highWater=emptyCounts();}
 return {reset,suspend,update({context,telemetry,now=Date.now()}={}){
  const gameTime=telemetry?.game?.gameTime;
  const statistics=telemetry?.statistics;
  if(!context||telemetry?.status!=='IN_PROGRESS'||!Number.isFinite(now)||!Number.isFinite(gameTime)||gameTime<0||!statistics?.blue||!statistics?.red){
   suspend();return [];
  }
  const key=JSON.stringify([context.id??null,context.game??null,context.blue?.id??null,context.red?.id??null]);
  const counts=Object.fromEntries(sides.map(side=>{
   const stats=teamStats(statistics,side);
   return [side,Object.fromEntries(kinds.map(kind=>[kind,count(stats[kind])]))];
  }));
  if(ledgerKey!==key)reset();
  const wallDelta=clock?now-clock.now:0,gameDelta=clock?gameTime-clock.gameTime:0;
  // Match main.js: tolerate two seconds of clock jitter and up to 4x playback.
  // A real seek starts a new timeline; a gap or wall-clock correction only rebases.
  if(clock&&wallDelta>=0&&(gameDelta< -2||gameDelta>wallDelta/1000*4+5))reset();
  const last=previous,baseline=!last||wallDelta<0||wallDelta>maxGapMs;
  ledgerKey=key;
  previous={counts};clock={gameTime,now};
  const events=[];
  for(const kind of kinds)for(const side of sides){
   const total=counts[side][kind],highest=highWater[side][kind];
   if(total===null)continue;
   highWater[side][kind]=highest===null?total:Math.max(highest,total);
   // Missing data is not zero. Recovery absorbs new totals into the baseline,
   // while retaining every earlier high-water mark across counter dips.
   if(baseline||last.counts[side][kind]===null||highest===null||total<=highest)continue;
   const event={id:`objective-${++sequence}`,side,kind,count:total,delta:total-highest,at:now,gameTime};
   if(kind==='dragons'){
    const types=dragonTypes(statistics,side),type=types.at(-1);
    if(types.length===total&&type&&type!=='unknown')event.dragonType=type;
   }
   events.push(event);
  }
  // A batched update yields at most one announcement per objective/side, never
  // one per increment. Excess simultaneous notifications are absorbed by baseline.
  return events.slice(0,maxEventsPerFrame);
 }};
}
