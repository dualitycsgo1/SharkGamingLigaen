const phases={BAN_PICK:'PICK / BAN',PLANNING:'FORBEREDELSE',FINALIZATION:'AFSLUTNING',GAME_STARTING:'KAMPSTART'};
const cellId=value=>Number.isSafeInteger(value)&&value>=0;
const actions=session=>Array.isArray(session?.actions)?session.actions.slice(0,40).flatMap(group=>Array.isArray(group)?group.slice(0,10):[]).filter(action=>action&&typeof action==='object'):[];
const side=player=>[100,'ORDER','blue'].includes(player?.team)?'blue':[200,'CHAOS','red'].includes(player?.team)?'red':null;

export function lhmDraftTeams(session){
 const own=Array.isArray(session?.myTeam)?session.myTeam:[],other=Array.isArray(session?.theirTeam)?session.theirTeam:[];
 const known=players=>players.length&&players.every(p=>side(p)&&side(p)===side(players[0]))?side(players[0]):null;
 const mine=known(own),theirs=known(other),verified=!!mine&&!!theirs&&mine!==theirs;
 const swapped=verified&&mine==='red';
 return {verified,blue:swapped?other:own,red:swapped?own:other,
  blueBans:session?.bans?.[swapped?'theirTeamBans':'myTeamBans'],redBans:session?.bans?.[swapped?'myTeamBans':'theirTeamBans']};
}

// The addon may serve cached LCU data with HTTP 200 after losing its source.
// Only a changed measured timer/source timestamp proves that clock is updating.
export function createLhmDraftObservation(){
 let signature=null,observedAt=0;
 return {reset(){signature=null;observedAt=0;},update(session,now){
  if(!session?.timer||!Number.isFinite(now)){this.reset();return 0;}
  const timer=session.timer;
  const next=JSON.stringify([session.gameId,timer.phase,timer.adjustedTimeLeftInPhase,timer.timeLeftInPhase,timer.internalNowInEpochMs,timer.isInfinite]);
  if(next!==signature){signature=next;observedAt=now;}
  return observedAt;
 }};
}

// Champion intent is only a hover. Only a completed pick action for the same
// actor and champion confirms a lock; swaps/trades must not replay old locks.
export function lhmPickLock(session,player){
 if(!cellId(player?.cellId)||!Number.isSafeInteger(player.championId)||player.championId<=0)return null;
 const picks=actions(session).filter(action=>action.type==='pick'&&action.actorCellId===player.cellId);
 const exact=picks.filter(action=>action.championId===player.championId);
 if(exact.some(action=>action.completed===true))return true;
 if(exact.some(action=>action.completed===false))return false;
 return null;
}

// The addon passes the LCU session through unchanged. Render its measured
// milliseconds only; do not infer a deadline or a standard pick duration.
export function lhmDraftClock(session,{now=Date.now(),receivedAt=0,stale=false}={}){
 const age=now-receivedAt,timer=session?.timer;
 if(stale||!Number.isFinite(receivedAt)||receivedAt<=0||!Number.isFinite(age)||age<0||age>5000||
  !timer||timer.isInfinite===true||!Object.hasOwn(phases,timer.phase))return null;
 const remaining=timer.adjustedTimeLeftInPhase??timer.timeLeftInPhase;
 if(!Number.isFinite(remaining)||remaining<0||remaining>3600000)return null;
 const seconds=Math.ceil(remaining/1000);
 const active=actions(session).filter(action=>action.isInProgress===true&&action.completed===false&&['pick','ban'].includes(action.type));
 const roster=[...(Array.isArray(session.myTeam)?session.myTeam:[]),...(Array.isArray(session.theirTeam)?session.theirTeam:[])];
 const targets=active.map(action=>{
  const players=roster.filter(player=>cellId(player?.cellId)&&player.cellId===action.actorCellId);
  return {side:players.length===1?side(players[0]):null,action:action.type};
 });
 const target=lhmDraftTeams(session).verified&&targets.length&&targets.every(t=>t.side&&t.side===targets[0].side&&t.action===targets[0].action)?targets[0]:null;
 return {seconds,text:`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`,side:target?.side||null,
  label:target?`${target.side.toUpperCase()} · ${target.action.toUpperCase()}`:phases[timer.phase]};
}
