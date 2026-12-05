import {secureRandomUUID} from './browser-crypto.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountInterview({root,state,post,stage,onDirty,discard,notice}){
 const s=state.preview.interview,owner=secureRandomUUID();root.dataset.interviewOwner=owner;
 const current=()=>root.isConnected&&root.dataset.interviewOwner===owner;
 if(!state.setup){root.innerHTML='<h2>Interview</h2><p>Vælg en kamp i Setup først.</p>';return;}
 const render=players=>{
  if(!current())return;
  const teams=[...new Map(players.map(p=>[p.team.id,p.team])).values()];
  root.innerHTML=`<form id="interview-form"><div class="section-head"><div><h2>Interview</h2><p>${esc(state.setup.team1)} / ${esc(state.setup.team2)}</p></div><span class="tag">FULDSKÆRM</span></div><label>Spiller<select name="playerKey" required><option value="">Vælg spiller…</option>${teams.map(t=>`<optgroup label="${esc(t.name)}">${players.filter(p=>p.team.id===t.id).map(p=>`<option value="${esc(p.key)}" ${p.key===s.playerKey?'selected':''}>${esc(p.name)} · ${esc(p.role)}</option>`).join('')}</optgroup>`).join('')}</select></label>${!players.length?'<p>Ingen spillere i holdkortene. Opdatér holdkortene i divisionens ark.</p>':''}<div class="save-row"><button class="primary" type="submit" ${players.length?'':'disabled'}>Opdatér preview</button><button type="button" id="interview-discard">Genindlæs felter</button><p>TAKE sender grafikken på.</p></div></form>`;
  const form=root.querySelector('form');form.onchange=onDirty;
  form.onsubmit=async e=>{e.preventDefault();await stage({playerKey:new FormData(form).get('playerKey')});};
  root.querySelector('#interview-discard').onclick=discard;
 };
 if(s.matchId===state.setup.matchId&&s.league?.id===state.setup.leagueId){render(s.players);return;}
 root.innerHTML='<p>Henter kampens spillere…</p>';
 post('/api/league',{id:state.setup.leagueId}).then(l=>{
  const match=l.matches.find(m=>m.id===state.setup.matchId);if(!match)throw Error('Opdatér kampen i Setup.');
  render([match.team1Id,match.team2Id].flatMap(id=>{const t=l.teams.find(t=>t.id===id);return (t?.players||[]).map((p,i)=>({key:`${id}:${i}`,name:p.name,role:p.role,team:t})).filter(p=>p.name?.trim());}));
 }).catch(e=>{if(current()){root.innerHTML='<p>Holdkort kunne ikke hentes.</p>';notice(e.message);}});
}
