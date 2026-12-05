import {createSessionClient} from './session-client.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const form=document.querySelector('#aliases'),status=document.querySelector('#status'),client=createSessionClient({onUnauthorized:()=>{document.body.hidden=true;}});
let revision,busy=false;
async function load(){
 const state=await client.request('/api/state');revision=state.revision;
 const teams=[state.setup?.lol?.blue,state.setup?.lol?.red].filter(Boolean);
 if(!teams.length){form.innerHTML='<p>Vælg en kamp i Setup først.</p>';return;}
 form.innerHTML=teams.map(team=>`<h2>${esc(team.name)}</h2>${(team.players||[]).map(player=>{const key=`${team.id}:${player.name}`;return `<label>${esc(player.name)} · ${esc(player.role)}<input name="${esc(key)}" value="${esc(state.lolAliases?.[key]||'')}" placeholder="${esc(player.name)}" maxlength="100"></label>`;}).join('')}`).join('')+'<div class="save-row"><button class="primary">Gem spillerparring</button><button type="button" id="reload">Genindlæs</button></div>';
 document.querySelector('#reload').onclick=()=>load().catch(cause=>{status.textContent=cause.message;});
}
async function start(){
 const user=await client.requireSession();if(!user)return;
 try{sessionStorage.removeItem('controlToken');}catch{}
 document.querySelector('#account-user').textContent=`${user.username} · ${user.role==='admin'?'Administrator':'Producer'}`;
 document.querySelector('#logout').onclick=async event=>{event.target.disabled=true;try{await client.logout();}catch(cause){status.textContent=cause.message;event.target.disabled=false;}};
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;busy=true;
  const data={revision,aliases:Object.fromEntries(new FormData(form))};for(const button of form.querySelectorAll('button'))button.disabled=true;
  try{const state=await client.request('/api/lhm/aliases',{method:'POST',data});revision=state.revision;status.textContent='Spillerparring gemt.';}
  catch(cause){status.textContent=cause.message;}
  finally{busy=false;for(const button of form.querySelectorAll('button'))button.disabled=false;}
 };
 const check=()=>client.requireSession().catch(cause=>{if(cause.status!==401)status.textContent='Loginstatus kunne ikke kontrolleres. Prøv igen, når forbindelsen er tilbage.';});
 addEventListener('focus',check);setInterval(check,60000);
 await load();
}
start().catch(cause=>{status.textContent=cause.message||'Spillerparring kunne ikke indlæses.';});
