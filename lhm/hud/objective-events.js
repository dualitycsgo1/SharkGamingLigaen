import {dragonTypes,teamStats} from './model.js';

const sides=['blue','red'];
const kinds=['dragons','barons','heralds','grubs','towers'];
const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const maxGapMs=8000,maxEventsPerFrame=4;

// Call only for newly received addon frames. No timers and no wall-clock events:
// the first frame after startup, a seek, a disconnect or a new match is a baseline.
export function createObjectiveTracker(){
 let previous=null,sequence=0;
 function reset(){previous=null;}
 return {reset,update({context,telemetry,now=Date.now()}={}){
  const gameTime=telemetry?.game?.gameTime;
  const statistics=telemetry?.statistics;
  if(!context||telemetry?.status!=='IN_PROGRESS'||!Number.isFinite(now)||!Number.isFinite(gameTime)||gameTime<0||!statistics?.blue||!statistics?.red){
   reset();return [];
  }
  const key=JSON.stringify([context.id??null,context.game??null,context.blue?.id??null,context.red?.id??null]);
  const counts=Object.fromEntries(sides.map(side=>{
   const stats=teamStats(statistics,side);
   return [side,Object.fromEntries(kinds.map(kind=>[kind,count(stats[kind])]))];
  }));
  const current={key,gameTime,now,counts};
  const last=previous;previous=current;
  if(!last||last.key!==key)return [];
  const wallDelta=now-last.now,gameDelta=gameTime-last.gameTime;
  // Permit ordinary timing jitter and up to 4x replay playback. Large clock jumps
  // indicate a seek; old objectives must not be announced as freshly secured.
  if(wallDelta<0||wallDelta>maxGapMs||gameDelta<0||gameDelta>wallDelta/1000*4+5)return [];
  if(sides.some(side=>kinds.some(kind=>counts[side][kind]!==null&&last.counts[side][kind]!==null&&counts[side][kind]<last.counts[side][kind])))return [];
  const events=[];
  for(const kind of kinds)for(const side of sides){
   const total=counts[side][kind],before=last.counts[side][kind];
   // Missing data is not zero. Its first valid value establishes a baseline.
   if(total===null||before===null||total<=before)continue;
   const event={id:`objective-${++sequence}`,side,kind,count:total,delta:total-before,at:now,gameTime};
   if(kind==='dragons'){
    const type=dragonTypes(statistics,side).at(-1);
    if(type&&type!=='unknown')event.dragonType=type;
   }
   events.push(event);
  }
  // A batched update yields at most one announcement per objective/side, never
  // one per increment. Excess simultaneous notifications are absorbed by baseline.
  return events.slice(0,maxEventsPerFrame);
 }};
}
