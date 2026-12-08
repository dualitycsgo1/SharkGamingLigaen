export const DRAFT_CLOCK_MAX_AGE_MS=5000;

export const draftObservationTime=(value,now=Date.now())=>Number.isFinite(value)&&value>0&&Number.isFinite(now)&&value<=now?value:0;

// The bridge sends the seconds actually visible in Drafter. There is no
// inferred duration, countdown or running/paused flag between observations.
export function createDraftClock(value,receivedAt){
 if(!value||typeof value!=='object'||Array.isArray(value)||
  !['blue','red'].includes(value.side)||!['pick','ban'].includes(value.action)||
  !Number.isInteger(value.slot)||value.slot<0||value.slot>4||
  !Number.isInteger(value.remaining)||value.remaining<0||value.remaining>600||
  !Number.isFinite(receivedAt)||receivedAt<=0)return null;
 return {side:value.side,action:value.action,slot:value.slot,remaining:value.remaining,receivedAt};
}

export function readDraftClock(value,now=Date.now()){
 const clock=createDraftClock(value,value?.receivedAt);
 if(!clock||!Number.isFinite(now)||now<clock.receivedAt||now-clock.receivedAt>DRAFT_CLOCK_MAX_AGE_MS)return null;
 return clock;
}

export function draftPickLocks(value,picks){
 if(!Array.isArray(value)||value.length!==5||Array.from(value).some(flag=>flag!==null&&typeof flag!=='boolean'))return Array(5).fill(null);
 return value.map((flag,index)=>flag===true?typeof picks?.[index]==='string'&&picks[index].trim()&&picks[index]!=='None'?true:null:flag);
}
