export function createBridgeStatus({now=Date.now}={}){
 let serverOffset=0;
 return {
  update(state){if(Number.isFinite(state?.serverTime))serverOffset=state.serverTime-now();},
  text(state){
   const bridge=state?.bridge,studio=state?.preview?.studio;
   const target=state?.setup?.room?state.setup:studio?.source==='bridge'?studio:null;
   const age=now()+serverOffset-bridge?.receivedAt;
   const active=!!target?.room&&Number.isInteger(target.game)&&target.game>0&&bridge?.room===target.room&&bridge?.game===target.game&&(!Number.isFinite(target.updatedAt)||bridge.receivedAt>=target.updatedAt);
   if(active&&bridge.data&&Number.isFinite(bridge.receivedAt)&&bridge.receivedAt>0&&age>=0&&age<10000)return `BRIDGE · ${target.room} / G${target.game}`;
   if(!state?.worker?.enabled)return 'BRIDGE · INGEN NYE DATA';
   return {starting:'SERVER · STARTER',opening:'SERVER · ÅBNER DRAFT',waiting:'SERVER · AFVENTER DRAFT-DATA',retrying:'SERVER · GENFORBINDER',stopped:'SERVER · STOPPET',blocked:'SERVER · AFVIST AF DRAFTER · BRUG CHROME-BRIDGE',idle:'SERVER · KLAR'}[state.worker.status]||'SERVER · AFVENTER DATA';
  }
 };
}
