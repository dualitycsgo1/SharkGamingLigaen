const DEFAULT_SECONDS=600,MAX_SECONDS=86400;
const seconds=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=MAX_SECONDS;
const timestamp=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=Number.MAX_SAFE_INTEGER;
const rounded=(value,fallback)=>seconds(value)?Math.ceil(value):fallback;

// Once a global countdown exists, per-scene values are compatibility projections
// only. Legacy program is the source during migration, including an active endAt.
export function getCountdown(state){
 const canonical=state?.countdown;
 const migrated=!!state&&Object.hasOwn(state,'countdown');
 const source=migrated?(canonical&&typeof canonical==='object'&&!Array.isArray(canonical)?canonical:{}):null;
 const legacy=migrated?null:state?.program?.pause;
 const duration=rounded(source?.duration??legacy?.duration,DEFAULT_SECONDS);
 const timer=source||legacy?.timer;
 return {duration,remaining:rounded(timer?.remaining,duration),endAt:timestamp(timer?.endAt)?timer.endAt:null};
}
export function remainingCount(countdown,now=Date.now()){
 if(!countdown)return 0;
 if(countdown.endAt===null||!timestamp(countdown.endAt))return rounded(countdown.remaining,0);
 if(!Number.isFinite(now))return rounded(countdown.remaining,0);
 return Math.min(MAX_SECONDS,Math.max(0,Math.ceil((countdown.endAt-now)/1000)));
}
export function syncCountdown(state){
 const countdown=getCountdown(state);
 state.countdown=countdown;
 for(const bus of ['preview','program']){
  const scene=state[bus]?.pause;
  if(scene){scene.duration=countdown.duration;scene.timer={remaining:countdown.remaining,endAt:countdown.endAt};}
 }
 return countdown;
}
export function migrateCountdown(state){
 const before=JSON.stringify([state.countdown,state.preview?.pause?.duration,state.preview?.pause?.timer,state.program?.pause?.duration,state.program?.pause?.timer]);
 syncCountdown(state);
 return before!==JSON.stringify([state.countdown,state.preview?.pause?.duration,state.preview?.pause?.timer,state.program?.pause?.duration,state.program?.pause?.timer]);
}
export function applyCountdown(state,{command,seconds:requested},now=Date.now()){
 if(!timestamp(now)||now>Number.MAX_SAFE_INTEGER-MAX_SECONDS*1000)throw Error('Ugyldigt tidspunkt til nedtællingen.');
 const countdown=getCountdown(state);
 if(command==='start'){
  if(countdown.endAt===null)countdown.endAt=now+countdown.remaining*1000;
 }else if(command==='pause'){
  countdown.remaining=remainingCount(countdown,now);countdown.endAt=null;
 }else if(command==='reset'){
  countdown.remaining=countdown.duration;countdown.endAt=null;
 }else if(command==='set'){
  if(!Number.isInteger(requested)||requested<0||requested>MAX_SECONDS)throw Error('Nedtællingen skal være et helt antal sekunder mellem 0 og 86400.');
  const running=countdown.endAt!==null;
  countdown.duration=requested;countdown.remaining=requested;
  countdown.endAt=running?now+requested*1000:null;
 }else throw Error('Ukendt timer-kommando');
 state.countdown=countdown;syncCountdown(state);
}
