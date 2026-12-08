import catalog from '../../config/champions.json' with {type:'json'};
import {champions} from '../../public/champions.js';
import {pairPlayers,teamStats} from './model.js';
import {objectiveIcon,renderObjectives,renderObjectiveEvents,renderObjectiveFlash} from './objectives.js';
import {renderScoreboard} from './scoreboard.js';
import {renderPlayerPanels} from './player-panels.js';
import {renderPartners} from './partners.js';
import {getObjectiveTimers} from './objective-timers.js';
import {renderObjectiveTimers} from './objective-timer-view.js';
import {lhmPickLock,lhmDraftClock,lhmDraftTeams} from './draft-state.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>typeof v==='number'&&Number.isFinite(v)?Math.floor(v):'—';
const seriesWins=format=>{
 const bestOf=Number(/^BO(1|3|5|7|9)$/i.exec(String(format??'').trim())?.[1]);
 // Invalid metadata uses a bounded BO3 graphic, never an inferred match outcome.
 return bestOf?Math.ceil(bestOf/2):2;
};
const time=v=>typeof v==='number'?`${Math.floor(v/60)}:${String(Math.floor(v%60)).padStart(2,'0')}`:'—';
const gold=v=>typeof v==='number'?`${(v/1000).toFixed(1)}k`:'—';
const asset=(server,path)=>/^\/assets\/[\w/.-]+\.(png|jpg|webp|svg)$/.test(path||'')?server+path:'';
const logo=(team,server)=>asset(server,team?.logo)?`<img class="team-logo" src="${esc(asset(server,team.logo))}" alt="">`:'';
const champ=(name,server,kind='icon')=>champions[name]?`<img class="champion" src="${esc(server)}/champions/${champions[name]}/${kind}" alt="">`:'';
export function renderHud({context,telemetry,server,settings={},localStale=false,variant='',events=[],objectiveTimers,telemetryAt=0,now=Date.now()}){
 // Remote metadata freshness must not dim local values or hide respawn timers.
 const stale=localStale;
 if(settings.hidden||!context)return '';
 const isDraft=variant==='draft'||settings.draft||telemetry?.status==='CHAMP_SELECT';
 const t=telemetry||{};
 const bar=side=>{
  const team=context[side],stats=teamStats(t.statistics,side),other=teamStats(t.statistics,side==='blue'?'red':'blue');
  const lead=stats.gold!==null&&other.gold!==null?stats.gold-other.gold:0;
  const towerEvent=events.find(e=>e.side===side&&e.kind==='towers');
  return `<div class="team ${side}" data-key="team-${side}"><div class="team-crest">${logo(team,server)}</div><div class="team-name"><strong>${esc(team.short||team.name)}</strong><div class="series" aria-label="Series score ${n(team.score)}">${Array.from({length:seriesWins(context.format)},(_,i)=>`<i data-key="series-${i}" class="${i<team.score?'won':''}"></i>`).join('')}</div></div><div class="macro"><div class="gold-stat" data-key="${side}-gold">${objectiveIcon('gold')}<b>${gold(stats.gold)}</b>${lead>=100?`<span class="gold-lead">+${gold(lead)}</span>`:''}</div><div class="tower-stat" data-key="${side}-towers" aria-label="Towers: ${n(stats.towers)}">${objectiveIcon('towers')}<b>${n(stats.towers)}</b><span>TOWERS</span>${renderObjectiveFlash(towerEvent)}</div></div><div class="kill-stat" aria-label="Kills: ${n(stats.kills)}"><b class="kills">${n(stats.kills)}</b><span>KILLS</span></div></div>`;
 };
 const header=`<header class="matchbar ${stale?'stale':''}" data-key="matchbar">${bar('blue')}<div class="match-center" data-key="match-center"><img src="assets/liga-white.svg" alt="Shark Gaming Ligaen"><strong>${isDraft?'DRAFT':time(t.game?.gameTime)}</strong><span>GAME ${n(context.game)}</span></div>${bar('red')}</header>`;
 if(isDraft){
  const championName=id=>catalog.champions.find(c=>Number(c.key)===Number(id))?.name||'';
  const draft=t.picks;
  const draftTeams=lhmDraftTeams(draft);
  const picks=side=>`<div class="draft-team ${side}" data-key="draft-team:${side}"><h2>${esc(context[side].name)}</h2><div class="picks">${Array.from({length:5},(_,i)=>{
   const p=draftTeams[side]?.[i];
   return {name:championName(p?.championId),locked:lhmPickLock(draft,p),player:p?pairPlayers([{...p,team:side,position:p.assignedPosition}],context)[0]:null};
  }).map(({name,player,locked},i)=>`<div class="pick" data-key="draft-pick:${side}:${i}" data-draft-slot="${side}:${i}" data-draft-champion="${esc(name)}" data-draft-locked="${locked===null?'unknown':locked}" style="--draft-lock-color:${side==='blue'?'#5984ff':'#2cf3ee'}">${champ(name,server,'portrait').replace('class="champion"','class="champion" data-draft-portrait')}<span class="draft-lock-sweep" data-draft-lock-sweep aria-hidden="true"></span><span class="draft-lock-accent" data-draft-lock-accent aria-hidden="true"></span><div class="pick-name"><strong>${esc(player?.tag||name||'—')}</strong><span>${esc(name||'PICK '+(i+1))}</span></div></div>`).join('')}</div><div class="bans"><span>BANS</span>${Array.from({length:5},(_,i)=>championName(draftTeams[side+'Bans']?.[i])).map(name=>`<div>${champ(name,server)}<span>${esc(name||'—')}</span></div>`).join('')}</div></div>`;
  const clock=lhmDraftClock(draft,{now,receivedAt:telemetryAt,stale});
  const timer=clock?`<aside class="draft-clock ${clock.side||'neutral'}" data-key="draft-clock" aria-label="${esc(clock.label+' '+clock.text)}"><span>${esc(clock.label)}</span><strong>${clock.text}</strong></aside>`:'';
  // Match each API player by identity; champion selections also come directly from LHM.
  return `<div class="draft-background"></div>${header}${timer}<section class="draft-board">${picks('blue')}${picks('red')}</section><footer class="draft-footer">${esc(context.league)}<span>${esc(draft?.timer?.phase||'')}</span></footer>`;
 }
 return `${header}${!settings.hide_objective_timers?renderObjectiveTimers(objectiveTimers??getObjectiveTimers(t,{stale,schedules:settings.disable_first_spawn_timers!==true})):''}${!settings.hide_partners?renderPartners({now}):''}${!settings.hide_player_panels&&t.status==='IN_PROGRESS'?renderPlayerPanels({context,telemetry:t,server,stale}):''}<div class="objective-bars" data-key="objective-bars">${renderObjectives(t.statistics,'blue',events.find(e=>e.side==='blue'))}${renderObjectives(t.statistics,'red',events.find(e=>e.side==='red'))}</div>${renderObjectiveEvents(events,context)}<div class="league-bug" data-key="league-bug"><img src="assets/shark.png" alt=""><span>${esc(context.league)}</span></div>${settings.scoreboard||variant==='scoreboard'?renderScoreboard({context,telemetry:t,server}):''}`;
}
