import {atmosphere} from './atmosphere.js';
import {enterGraphic} from './motion.js';
import {pauseCue,pauseGraphic,studioGraphic,interviewGraphic,draftClockGraphic} from './broadcast-output.js';
import {createDraftLockMotion,createDraftObservationGate,patchDraftHTML} from './draft-motion.js';
import {leagueGraphic,logo,teamDetail} from './league-output.js';
import {globalCountdown,countdownSeconds,countdownText,stableCountdownHTML} from './countdown-view.js';
const channel=location.pathname.split('/').pop();
const bus=new URLSearchParams(location.search).get('bus')==='preview'?'preview':'program';
const canvas=document.querySelector('#canvas');
const scene=document.querySelector('#scene'),wipe=document.querySelector('#wipe'),wipePanel=wipe.firstElementChild;
const draftMotion=createDraftLockMotion(scene);
const draftObservations=createDraftObservationGate();
const backdrop=document.querySelector('#cvi-backdrop'),haze=document.querySelector('#atmosphere'),drawAtmosphere=atmosphere(haze);
let state,offset=0,lastHTML='',lastKey='',lastRender=0,paintedRevision=-1;
let draftFeedReady=false;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fit(){canvas.style.transform=`scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
addEventListener('resize',fit);fit();
function render(){
 if(!state)return;const s=state[bus][channel];if(!s)return;let html='';const now=Date.now()+offset;
 const full=(channel==='pause'&&!!s.production)||channel==='interview';backdrop.hidden=!full;haze.hidden=!full;
 if(bus==='program'&&state.blackout[channel]){backdrop.hidden=true;haze.hidden=true;draftMotion.reset();scene.replaceChildren();wipe.hidden=true;lastHTML='';lastKey='';return;}
 const cue=channel==='pause'?pauseCue(s,now,bus):null;
 const key=channel==='pause'?`${state.lastTake.pause||0}:${cue.cue}:${cue.index}`:channel==='studio'?`${state.lastTake.studio||0}:${s.graphic}`:channel==='interview'?`${state.lastTake.interview||0}:${s.playerKey}`:'';
 const boundary=bus==='program'?(channel==='pause'?Math.max(state.lastTake.pause||0,cue.boundary):channel==='interview'?(state.lastTake.interview||0):0):0;
 const elapsed=now-boundary,transition=boundary>0&&elapsed>=0&&elapsed<920;
 wipe.hidden=!transition;
 if(transition){const ease=t=>1-Math.pow(1-t,3);const x=elapsed<380?-115+115*ease(elapsed/380):elapsed<520?0:115*Math.pow((elapsed-520)/400,3);wipePanel.style.transform=`translateX(${x}%) skewX(-12deg)`;}
 if(full)drawAtmosphere(now);
 if(transition&&elapsed<420&&lastHTML&&key!==lastKey)return;
 if(now-lastRender<100&&paintedRevision===state.revision&&lastKey===key)return;lastRender=now;paintedRevision=state.revision;
 const countdown=globalCountdown(state),seconds=countdownSeconds(countdown,now);
 const broadcast=channel==='pause'?pauseGraphic(s,cue.cue,now,bus,countdown):channel==='studio'?studioGraphic(s,now):channel==='interview'?interviewGraphic(s):null;
 const leagueView=channel==='pause'?leagueGraphic(s):null;
 if(broadcast!==null){html=broadcast;} else if(leagueView){html=leagueView;} else if(channel==='pause'){
  html=`<img class="holding" src="/assets/${esc(s.screen)}" alt=""><div class="holding-info"><div><div class="eyebrow">${esc(s.info)}</div><div class="teams holding-teams">${s.league?.team1?logo(s.league.team1):''}<b>${esc(s.team1)}</b> <span>VS</span> <b>${esc(s.team2)}</b>${s.league?.team2?logo(s.league.team2):''}</div></div>${s.showTimer?`<div class="countdown" data-countdown-value>${countdownText(seconds)}</div>`:''}</div>`;
 } else if(channel==='studio'){
  const team=(side,name,score)=>`<section class="${side}" data-key="draft-side-${side}"><div class="team-head" data-key="team-header"><span class="draft-team-label" data-key="team-label">${logo(side==='blue'?s.league?.team1:s.league?.team2)}<span>${esc(name)}${teamDetail(side==='blue'?s.league?.team1:s.league?.team2)}</span></span>${draftClockGraphic(s.draftClock,side,now)}<b class="score" data-key="team-score">${score}</b></div><div class="picks">${s[side+'Picks'].map((c,i)=>`<div class="pick" data-key="pick-${i}"><span class="pick-index">PICK 0${i+1}</span><span class="champion ${c?'':'empty'}">${esc(c||'AFVENTER')}</span></div>`).join('')}</div><div class="ban-title">BANS</div><div class="bans">${s[side+'Bans'].map((c,i)=>`<div class="ban" data-key="ban-${i}">${esc(c||'—')}</div>`).join('')}</div></section>`;
  html=`<div class="studio"><div class="studio-head"><img class="studio-logo" src="/assets/liga-white.svg" alt="Shark Ligaen"><div class="phase"><div class="game-label">SHARK GAMING LIGAEN · GAME ${s.game}</div>${esc(s.phase)}</div></div><div class="draft-teams">${team('blue',s.team1,s.score1)}${team('red',s.team2,s.score2)}</div><div class="studio-footer"><span>EXPERT-BUILT / BATTLE-TESTED</span><img src="/assets/Powered-by-Shark-Gaming-600px.png" alt="Powered by Shark Gaming"></div></div>`;
 } else if(s.enabled&&s.playlist.length){
  const index=Math.max(0,Math.floor((now-(s.startedAt||now))/(s.interval*1000)))%s.playlist.length;
  const file=s.playlist[index],full=file==='03-Fullscreen-CTA.png';
  html=`<div class="sponsor ${full?'full':s.position}" style="width:${s.width}px"><img src="/assets/${esc(file)}" alt="Sponsor">${file==='01-Use-Code-Lower-Third.png'&&s.code?`<div class="sponsor-code">${esc(s.code)}</div>`:''}</div>`;
 }
 const stable=stableCountdownHTML(html);
 const isDraft=channel==='studio'&&(broadcast===null||!['clear','lineup1','lineup2','match'].includes(s.graphic));
 if(!isDraft||key!==lastKey)draftMotion.reset();
 if(stable!==lastHTML){
  if(isDraft)patchDraftHTML(scene,html);else scene.innerHTML=html;
  if(key!==lastKey&&html)enterGraphic(scene);lastHTML=stable;
 }else if(channel==='pause'){for(const timer of scene.querySelectorAll('[data-countdown-value]'))timer.textContent=countdownText(seconds);}
 if(isDraft){
  const teams=[s.league?.team1?.id||s.team1,s.league?.team2?.id||s.team2].sort();
  const observation=draftObservations.update({observedAt:s.draftObservedAt,now,connected:draftFeedReady});
  if(observation.baseline)draftMotion.reset();
  draftMotion.update({scope:JSON.stringify([state.lastTake.studio||0,s.game,teams]),active:observation.active});
 }
 lastKey=key;
}
const events=new EventSource(`/api/output/events?${new URLSearchParams({channel,bus})}`);
events.onopen=()=>{draftFeedReady=false;draftMotion.reset();draftObservations.reset();};
events.onmessage=e=>{if(!draftFeedReady)draftMotion.reset();draftFeedReady=true;state=JSON.parse(e.data);offset=state.serverTime-Date.now();render();};
function clearPrivatePreview(){if(bus!=='preview')return;events.close();state=undefined;draftFeedReady=false;draftMotion.reset();scene.replaceChildren();backdrop.hidden=true;haze.hidden=true;wipe.hidden=true;lastHTML='';lastKey='';}
events.addEventListener('auth-expired',clearPrivatePreview);
events.onerror=()=>{draftFeedReady=false;draftMotion.reset();draftObservations.reset();if(bus==='preview')fetch('/api/auth/session',{cache:'no-store'}).then(response=>response.json()).then(session=>{if(!session.authenticated)clearPrivatePreview();}).catch(()=>{});};
// Keep last good frame on disconnect; EventSource reconnects automatically.
function frame(){render();requestAnimationFrame(frame);}requestAnimationFrame(frame);
