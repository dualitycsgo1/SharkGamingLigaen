import {leagueGraphic,logo,teamDetail} from './league-output.js';
const channel=location.pathname.split('/').pop();
const bus=new URLSearchParams(location.search).get('bus')==='preview'?'preview':'program';
const canvas=document.querySelector('#canvas');
let state,offset=0,lastHTML='';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fit(){canvas.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',fit);fit();
function time(seconds){seconds=Math.max(0,Math.ceil(seconds));return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;}
function render(){
 if(!state)return;const s=state[bus][channel];if(!s)return;let html='';const now=Date.now()+offset;
 if(bus==='program'&&state.blackout[channel]){canvas.replaceChildren();lastHTML='';return;}
 const leagueView=channel==='pause'?leagueGraphic(s):null;
 if(leagueView){html=leagueView;} else if(channel==='pause'){
  const seconds=bus==='preview'?s.duration:s.timer.endAt===null?s.timer.remaining:(s.timer.endAt-now)/1000;
  html=`<img class="holding" src="/assets/${esc(s.screen)}" alt=""><div class="holding-info"><div><div class="eyebrow">${esc(s.info)}</div><div class="teams holding-teams">${s.league?.team1?logo(s.league.team1):''}<b>${esc(s.team1)}</b> <span>VS</span> <b>${esc(s.team2)}</b>${s.league?.team2?logo(s.league.team2):''}</div></div>${s.showTimer?`<div class="countdown">${time(seconds)}</div>`:''}</div>`;
 } else if(channel==='studio'){
  const team=(side,name,score)=>`<section class="${side}"><div class="team-head"><span class="draft-team-label">${logo(side==='blue'?s.league?.team1:s.league?.team2)}<span>${esc(name)}${teamDetail(side==='blue'?s.league?.team1:s.league?.team2)}</span></span><b class="score">${score}</b></div><div class="picks">${s[side+'Picks'].map((c,i)=>`<div class="pick"><span class="pick-index">PICK 0${i+1}</span><span class="champion ${c?'':'empty'}">${esc(c||'AFVENTER')}</span></div>`).join('')}</div><div class="ban-title">BANS</div><div class="bans">${s[side+'Bans'].map(c=>`<div class="ban">${esc(c||'—')}</div>`).join('')}</div></section>`;
  html=`<div class="studio"><div class="studio-head"><img class="studio-logo" src="/assets/liga-white.svg" alt="Shark Ligaen"><div class="phase"><div class="game-label">SHARK GAMING LIGAEN · GAME ${s.game}</div>${esc(s.phase)}</div></div><div class="draft-teams">${team('blue',s.team1,s.score1)}${team('red',s.team2,s.score2)}</div><div class="studio-footer"><span>EXPERT-BUILT / BATTLE-TESTED</span><img src="/assets/Powered-by-Shark-Gaming-600px.png" alt="Powered by Shark Gaming"></div></div>`;
 } else if(s.enabled&&s.playlist.length){
  const index=Math.max(0,Math.floor((now-(s.startedAt||now))/(s.interval*1000)))%s.playlist.length;
  const file=s.playlist[index],full=file==='03-Fullscreen-CTA.png';
  html=`<div class="sponsor ${full?'full':s.position}" style="width:${s.width}px"><img src="/assets/${esc(file)}" alt="Sponsor">${file==='01-Use-Code-Lower-Third.png'&&s.code?`<div class="sponsor-code">${esc(s.code)}</div>`:''}</div>`;
 }
 if(html!==lastHTML){canvas.innerHTML=html;lastHTML=html;}
}
const events=new EventSource('/api/events');events.onmessage=e=>{state=JSON.parse(e.data);offset=state.serverTime-Date.now();render();};
// Keep last good frame on disconnect; EventSource reconnects automatically.
setInterval(render,200);
