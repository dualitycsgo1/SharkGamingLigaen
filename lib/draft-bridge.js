import {draftFields,parseRoom} from './state.js';

// Clock samples/heartbeats must not invalidate an editor's optimistic revision.
// Picks, lock confirmations, scene identity and all other scene changes still do.
const editorial=value=>JSON.stringify(value,(key,entry)=>['draftClock','draftObservedAt'].includes(key)?undefined:entry);

export function applyDraftBridge(state,payload,now=Date.now()){
 const room=parseRoom(payload?.room),game=Number(payload?.game);
 if(!Number.isInteger(game)||game<1||game>5)throw Error('Ugyldigt spil');
 const data=draftFields(payload?.data,now),next=structuredClone(state);
 next.bridge={room,game,data,provider:payload.provider==='worker'?'worker':'extension',receivedAt:now};
 for(const bus of ['preview','program']){
  const scene=next[bus].studio;
  if(scene.source!=='bridge'||scene.room!==room||scene.game!==game||bus==='program'&&!scene.follow)continue;
  Object.assign(scene,data,scene.production?{team1:scene.team1,team2:scene.team2}:{});
  if(scene.league){
   if(scene.league.team1?.name!==scene.team1)scene.league.team1=null;
   if(scene.league.team2?.name!==scene.team2)scene.league.team2=null;
  }
 }
 if(editorial(next.preview)!==editorial(state.preview)||editorial(next.program)!==editorial(state.program))next.revision++;
 return next;
}
