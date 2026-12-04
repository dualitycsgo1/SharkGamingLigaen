const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const form=document.querySelector('#aliases'),status=document.querySelector('#status'),token=document.querySelector('#token');token.value=sessionStorage.getItem('controlToken')||'';
let revision;
async function load(){
 const s=await(await fetch('/api/state')).json();revision=s.revision;
 const teams=[s.preview.studio.league?.team1,s.preview.studio.league?.team2].filter(Boolean);
 if(!teams.length){form.innerHTML='<p>Vælg en kamp i Setup først.</p>';return;}
 form.innerHTML=teams.map(t=>`<h2>${esc(t.name)}</h2>${(t.players||[]).map(p=>{const key=`${t.id}:${p.name}`;return `<label>${esc(p.name)} · ${esc(p.role)}<input name="${esc(key)}" value="${esc(s.lolAliases?.[key]||'')}" placeholder="${esc(p.name)}" maxlength="100"></label>`;}).join('')}`).join('')+'<div class="save-row"><button class="primary">Gem spillerparring</button><button type="button" id="reload">Genindlæs</button></div>';
 document.querySelector('#reload').onclick=()=>load().catch(e=>status.textContent=e.message);
}
form.onsubmit=async e=>{e.preventDefault();try{const r=await fetch('/api/lhm/aliases',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token.value}`},body:JSON.stringify({revision,aliases:Object.fromEntries(new FormData(form))})});const s=await r.json();if(!r.ok)throw Error(s.error);revision=s.revision;status.textContent='Spillerparring gemt.';}catch(e){status.textContent=e.message;}};
load().catch(e=>status.textContent=e.message);
