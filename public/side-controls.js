const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let owners=0;

export function sideView(state){
 const match=state?.setup?.lol;
 if(!match?.blue?.id||!match?.red?.id||match.blue.id===match.red.id)return null;
 const scene=state.preview?.studio,setup=state.setup;
 const available=!!scene&&scene.selection?.leagueId===setup.leagueId&&scene.selection?.matchId===setup.matchId;
 return {blue:match.blue,red:match.red,game:match.game||setup.game||1,available};
}

export function sideSwapPayload(state){
 if(!sideView(state)?.available)throw Error('Studio-preview skal vise den aktive kamp. Klargør kampen i Setup igen.');
 const scene=structuredClone(state.preview.studio);
 scene.swapSides=!scene.swapSides;
 // Server hydration assigns teams/scores by ID. Draft slots stay on their side.
 return {channel:'studio',scene};
}

export function renderSideControls(state,{busy=false,error='',activeMatch=false}={}){
 const view=sideView(state);if(!view)return '';
 return `<section class="side-controls" aria-label="Holdenes sider" aria-busy="${busy}"><div class="side-controls__heading"><strong>${activeMatch?'Aktiv kamp · ':''}Blue / Red · Game ${esc(view.game)}</strong><button type="button" data-swap-sides ${busy||!view.available?'disabled':''}>⇄ Byt Blue / Red</button></div><div class="side-controls__teams">${['blue','red'].map(side=>`<div class="side-controls__team side-controls__team--${side}" data-side-team="${esc(view[side].id)}"><span>${side==='blue'?'BLUE SIDE':'RED SIDE'}</span><strong>${esc(view[side].name)}</strong></div>`).join('')}</div><p class="side-controls__note">Gælder straks i HUD’en. Studio-grafikker opdateres ved TAKE. Seriens sejre følger holdet.</p>${!view.available?'<p class="side-controls__error">Studio-preview viser en anden kamp. Klargør den aktive kamp i Setup igen.</p>':''}<p class="side-controls__error" role="alert">${esc(error)}</p></section>`;
}

export function mountSideControls({root,state,getState=()=>state,action}){
 const owner=String(++owners);root.dataset.sideOwner=owner;
 let snapshot=state,busy=false,error='';
 const current=()=>root.isConnected&&root.dataset.sideOwner===owner;
 const render=()=>{
  if(!current())return;
  root.innerHTML=renderSideControls(snapshot,{busy,error,activeMatch:true});
  const button=root.querySelector('[data-swap-sides]');
  if(button)button.onclick=async()=>{
   if(busy||!current())return;
   busy=true;error='';render();
   try{
    const saved=await action('stage',sideSwapPayload(getState()));
    if(saved)snapshot=getState();
    else error='Sideskiftet blev ikke bekræftet. Se beskeden øverst, og prøv igen.';
   }catch(cause){error=cause?.message||'Sideskiftet blev ikke bekræftet.';}
   finally{busy=false;render();}
  };
 };
 render();
 return {update(next){snapshot=next;render();}};
}
