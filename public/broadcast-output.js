import {champions} from './champions.js';
import {logo} from './league-output.js';
import {countdownSeconds,countdownText} from './countdown-view.js';
import {readDraftClock,draftPickLocks} from './draft-clock.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v===null||v===undefined?'—':esc(v);
const championImage=(name,kind)=>champions[name]?`<img class="champion-art" data-key="champion-image" ${kind==='portrait'?'data-draft-portrait ':''}src="/champions/${champions[name]}/${kind}" alt="">`:'';
const roles=['TOP','JUNGLE','MID','BOT','SUPPORT'];
const roleIcons={TOP:'top',TOPLANE:'top',JUNGLE:'jungle',JGL:'jungle',JG:'jungle',MID:'mid',MIDDLE:'mid',MIDLANE:'mid',BOT:'bot',BOTTOM:'bot',ADC:'bot',AD:'bot',SUPPORT:'support',SUP:'support',SUPP:'support'};
function roleLabel(role){const icon=roleIcons[String(role).trim().toUpperCase()];return `<span class="roster-role">${icon?`<img class="role-icon" src="/assets/roles/${icon}.png" alt="" aria-hidden="true">`:''}<span>${esc(role)}</span></span>`;}

function roster(team){return Array.from({length:5},(_,i)=>({role:team?.players?.[i]?.role||roles[i],name:team?.players?.[i]?.name||'Ikke oplyst'}));}
const brand='<img src="/assets/liga-white.svg" alt="Shark Gaming Ligaen">';
export function pauseCue(s,now,bus){
 const rotation=['match','standings','today','projection','lineup1','lineup2'];
 if(bus==='preview'||!s.rotation?.enabled)return {cue:s.cue||'match',index:0,boundary:0};
 const elapsed=Math.max(0,now-(s.rotation.startedAt||now)),index=Math.floor(elapsed/(s.rotation.interval*1000));
 return {cue:rotation[index%rotation.length],index,boundary:index>0?(s.rotation.startedAt+index*s.rotation.interval*1000):0};
}
function standings(s){const ids=[s.selection.team1Id,s.selection.team2Id];return `<div class="table-heading"><span>PLAC.</span><span>HOLD</span><span>SP.</span><span>V</span><span>T</span><span>POINT</span></div><div class="table-body">${s.production.standings.map(t=>`<div class="table-row ${ids.includes(t.id)?'featured':''}"><span class="rank">${num(t.rank)}</span><div class="table-team">${logo(t)}<b>${esc(t.name)}</b></div><span>${num(t.played)}</span><span>${num(t.wins)}</span><span>${num(t.losses)}</span><strong>${num(t.points)}</strong></div>`).join('')}</div>`;}
function lineup(team,compact=false){return `<div class="lineup ${compact?'compact':''}"><div class="lineup-identity">${logo(team)}<div><span class="broadcast-label">${esc(team?.short||'HOLDKORT')}</span><h2>${esc(team?.name)}</h2><p>${num(team?.points)} POINT <span>/</span> PLACERING ${num(team?.rank)}</p></div></div><div class="roster">${roster(team).map((p,i)=>`<div class="roster-player"><div>${roleLabel(p.role)}<strong>${esc(p.name)}</strong></div></div>`).join('')}</div></div>`;}
function match(s){const l=s.league,m=l.match;const team=t=>`<div class="hero-team">${logo(t)}<span class="broadcast-label">${esc(t?.short)}</span><h2>${esc(t?.name)}</h2><p><strong>${num(t?.points)}</strong> POINT <span>PLACERING ${num(t?.rank)}</span></p></div>`;return `<div class="match-hero">${team(l.team1)}<div class="match-versus"><span>${esc(m?.format||'—')}</span><strong>VS</strong><span>${esc(m?.round)}</span></div>${team(l.team2)}</div><div class="fixture-date"><span>KAMPSTART</span><strong>${esc(m?.date)} <i>/</i> ${esc(m?.time)}</strong></div>`;}
function today(s){const matches=s.production.today;return matches.length?`<div class="today-list">${matches.slice(0,8).map(m=>`<div class="today-match"><span class="today-time">${esc(m.time)}</span><div>${logo(m.team1)}<strong>${esc(m.team1.name)}</strong></div><b class="today-score">${m.completed?`${num(m.score1)} : ${num(m.score2)}`:'VS'}</b><div class="away"><strong>${esc(m.team2.name)}</strong>${logo(m.team2)}</div><small>${esc(m.round)}</small></div>`).join('')}</div>`:`<div class="empty-schedule"><span class="broadcast-label">${esc(s.production.date)}</span><h2>Ingen øvrige kampe i dag</h2></div>`;}
const place=x=>x.min===x.max?`#${x.min}`:`#${x.min}–${x.max}`;
function projection(s){
 const p=s.production.projection;
 if(!p.available)return `<div class="empty-schedule"><h2>Placering ikke tilgængelig</h2></div>`;
 const teams=[s.league.team1,s.league.team2];
 const identity=t=>`<div class="projection-identity">${logo(t)}<h2>${esc(t.name)}</h2><span>${num(t.points)} POINT NU</span></div>`;
 const result=(t,outcome)=>{const x=p.teams.find(x=>x.id===t.id)[outcome];return `<div class="projection-result"><strong>${place(x)}</strong><span>${x.points} <small>POINT</small></span></div>`;};
 return `<div class="projection-comparison">${identity(teams[0])}<div class="projection-results"><div class="projection-column-label">MULIG PLACERING</div>${[['win','SEJR'],['loss','NEDERLAG']].map(([key,label])=>`<div class="projection-row">${result(teams[0],key)}<span class="projection-outcome">${label}</span>${result(teams[1],key)}</div>`).join('')}</div>${identity(teams[1])}</div><p class="projection-note">Øvrige resultater uændret · Interval ved mapscore eller tiebreak</p>`;
}
export function pauseGraphic(s,cue,now,bus,countdown=s.timer){
 if(!s.production||!s.league)return null;
 const title={match:'Næste kamp',standings:'Stillingen',today:'Øvrige kampe i dag',projection:'På spil',lineup1:'Holdkort',lineup2:'Holdkort'}[cue];
 const content={match:()=>match(s),standings:()=>standings(s),today:()=>today(s),projection:()=>projection(s),lineup1:()=>lineup(s.league.team1),lineup2:()=>lineup(s.league.team2)}[cue]();
 const seconds=countdownSeconds(countdown,now);
 return `<section class="broadcast-page cue-${cue}"><header class="broadcast-header"><img class="cvi-shark-logo" src="/assets/Shark-Gaming-Logo-600px.png" alt="Shark Gaming"><div class="broadcast-title"><span class="broadcast-label">${esc(s.league.name)} <i>/</i> ${esc(s.league.season)}</span><h1>${title}</h1></div>${brand}</header><div class="broadcast-content">${content}</div><footer class="broadcast-footer"><span>SHARK GAMING LIGAEN</span><div class="rotation-progress">${['match','standings','today','projection','lineup1','lineup2'].map(c=>`<i class="${c===cue?'active':''}"></i>`).join('')}</div>${s.showTimer?`<div class="broadcast-timer"><span>START OM</span><strong data-countdown-value>${countdownText(seconds)}</strong></div>`:`<span>${esc(s.league.name)}</span>`}</footer></section>`;
}
export function draftClockGraphic(value,side,now=Date.now()){
 const clock=readDraftClock(value,now);
 return clock?.side===side?`<div class="draft-clock" data-key="draft-clock" aria-label="${clock.action==='pick'?'Pick':'Ban'}: ${clock.remaining} sekunder"><span>${clock.action.toUpperCase()}</span><strong>${clock.remaining}</strong></div>`:'';
}
export function studioGraphic(s,now=Date.now()){
 if(s.graphic==='clear')return '';
 if(!s.production||!s.league)return null;
 if(s.graphic==='lineup1'||s.graphic==='lineup2')return `<section class="studio-lineup"><div class="overlay-heading">${brand}<span>${esc(s.league.name)} · HOLDKORT</span></div>${lineup(s.graphic==='lineup1'?s.league.team1:s.league.team2,true)}</section>`;
 if(s.graphic==='match')return `<section class="studio-match"><div class="studio-match-brand">${brand}<span>${esc(s.league.name)}</span></div><div class="studio-match-team">${logo(s.league.team1)}<strong>${esc(s.team1)}</strong></div><div class="studio-match-vs"><b>${s.score1} : ${s.score2}</b><span>${esc(s.league.match?.format||'—')}</span></div><div class="studio-match-team away"><strong>${esc(s.team2)}</strong>${logo(s.league.team2)}</div></section>`;
 const side=(side,t,name,score)=>{
  const picks=s[side+'Picks'],locks=draftPickLocks(s[side+'PickLocks'],picks);
  return `<div class="draft-side ${side}" data-key="draft-side-${side}"><header data-key="team-header">${logo(t)}<strong data-key="team-name">${esc(name)}</strong>${draftClockGraphic(s.draftClock,side,now)}<b data-key="team-score">${num(score)}</b></header><div class="draft-picks" data-key="picks">${picks.map((p,i)=>`<div class="draft-slot ${locks[i]===true?'locked':''}" data-key="pick-${i}" data-draft-slot="${side}:${i}" data-draft-champion="${esc(p)}" data-draft-locked="${locks[i]===null?'unknown':locks[i]}">${championImage(p,'portrait')}<span data-key="pick-number">PICK 0${i+1}</span><strong data-key="champion-name">${esc(p||'—')}</strong><i class="draft-lock-sweep" data-key="lock-sweep" aria-hidden="true"></i><i class="draft-lock-accent" data-key="lock-accent" aria-hidden="true"></i></div>`).join('')}</div><div class="draft-bans" data-key="bans"><span data-key="ban-label">BANS</span>${s[side+'Bans'].map((p,i)=>`<b data-key="ban-${i}">${championImage(p,'icon')}<span>${esc(p||'—')}</span></b>`).join('')}</div></div>`;
 };
 return `<section class="studio-draft" data-key="studio-draft"><div class="draft-topline" data-key="draft-topline">${brand}<span data-key="game">GAME ${esc(s.game)}</span><strong data-key="phase">${esc(s.phase)}</strong><span data-key="league">${esc(s.league.name)}</span></div><div class="draft-overlay-teams" data-key="draft-teams">${side('blue',s.league.team1,s.team1,s.score1)}${side('red',s.league.team2,s.team2,s.score2)}</div></section>`;
}

export function interviewGraphic(s){
 const player=s.player;
 return `<section class="broadcast-page cue-interview"><header class="broadcast-header"><img class="cvi-shark-logo" src="/assets/Shark-Gaming-Logo-600px.png" alt="Shark Gaming"><div class="broadcast-title"><span class="broadcast-label">${esc(s.league?.name||'Shark Gaming Ligaen')}</span><h1>Interview</h1></div>${brand}</header>${player?`<div class="interview-identity"><div class="interview-player"><span class="broadcast-label">${esc(player.team.name)}</span><h2>${esc(player.name)}</h2>${roleLabel(player.role)}</div><div class="interview-emblem">${logo(player.team)}</div></div>`:''}</section>`;
}
