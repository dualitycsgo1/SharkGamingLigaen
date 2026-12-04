import catalog from '../../config/champions.json' with {type:'json'};
import {champions} from '../../public/champions.js';
import {pairPlayers,teamStats,roleId} from './model.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>typeof v==='number'&&Number.isFinite(v)?Math.floor(v):'—';
const time=v=>typeof v==='number'?`${Math.floor(v/60)}:${String(Math.floor(v%60)).padStart(2,'0')}`:'—';
const gold=v=>typeof v==='number'?`${(v/1000).toFixed(1)}k`:'—';
const asset=(server,path)=>/^\/assets\/[\w/.-]+\.(png|jpg|webp|svg)$/.test(path||'')?server+path:'';
const logo=(team,server)=>asset(server,team?.logo)?`<img class="team-logo" src="${esc(asset(server,team.logo))}" alt="">`:'';
const champ=(name,server,kind='icon')=>champions[name]?`<img class="champion" src="${esc(server)}/champions/${champions[name]}/${kind}" alt="">`:'';
const role=value=>roleId(value)?`<img class="role" src="assets/roles/${roleId(value)}.png" alt="${esc(value)}">`:'';
export function renderHud({context,telemetry,server,settings={},stale=false,variant=''}){
 if(settings.hidden||!context)return '';
 const isDraft=variant==='draft'||settings.draft||telemetry?.status==='CHAMP_SELECT';
 const t=telemetry||{};
 const bar=side=>{const team=context[side],stats=teamStats(t.statistics,side);return `<div class="team ${side}">${logo(team,server)}<div class="team-name"><strong>${esc(team.short||team.name)}</strong><span>${esc(team.name)}</span><div class="series">${Array.from({length:Math.ceil(Number(String(context.format).match(/\d+/)?.[0]||3)/2)},(_,i)=>`<i class="${i<team.score?'won':''}"></i>`).join('')}</div></div><div class="macro"><span><b>${gold(stats.gold)}</b> GOLD</span><span><b>${n(stats.towers)}</b> TOWERS</span></div><b class="kills">${n(stats.kills)}</b></div>`;};
 const header=`<header class="matchbar ${stale?'stale':''}">${bar('blue')}<div class="match-center"><img src="assets/liga-white.svg" alt="Shark Gaming Ligaen"><strong>${isDraft?'DRAFT':time(t.game?.gameTime)}</strong><span>GAME ${context.game}</span></div>${bar('red')}</header>`;
 if(isDraft){
  const championName=id=>catalog.champions.find(c=>Number(c.key)===Number(id))?.name||'';
  const draft=t.picks;
  const picks=side=>`<div class="draft-team ${side}"><h2>${esc(context[side].name)}</h2><div class="picks">${Array.from({length:5},(_,i)=>{const p=draft?.[side==='blue'?'myTeam':'theirTeam']?.[i];return {name:championName(p?.championId),player:p?pairPlayers([{...p,team:side,position:p.assignedPosition}],context)[0]:null};}).map(({name,player},i)=>`<div class="pick">${champ(name,server,'portrait')}<div class="pick-name"><strong>${esc(player?.tag||name||'—')}</strong><span>${esc(name||'PICK '+(i+1))}</span></div></div>`).join('')}</div><div class="bans"><span>BANS</span>${Array.from({length:5},(_,i)=>championName(draft?.bans?.[side==='blue'?'myTeamBans':'theirTeamBans']?.[i])).map(name=>`<div>${champ(name,server)}<span>${esc(name||'—')}</span></div>`).join('')}</div></div>`;
  // Match each API player by identity; champion selections also come directly from LHM.
  return `<div class="draft-background"></div>${header}<section class="draft-board">${picks('blue')}${picks('red')}</section><footer class="draft-footer">${esc(context.league)}<span>${esc(draft?.timer?.phase||'')}</span></footer>`;
 }
 const players=pairPlayers(t.players,context);
 const rows=side=>players.filter(p=>p.side===side).sort((a,b)=>['top','jungle','mid','bot','support'].indexOf(roleId(a.role))-['top','jungle','mid','bot','support'].indexOf(roleId(b.role))).map(p=>`<div class="player-row ${p.isDead?'dead':''}">${role(p.role)}${champ(p.championName,server)}<div class="player-name"><strong>${esc(p.tag)}</strong><span>${esc(p.championName)} · LV ${n(p.level)}</span></div><b>${n(p.scores?.kills)} / ${n(p.scores?.deaths)} / ${n(p.scores?.assists)}</b><span class="cs">${n(p.scores?.creepScore)} <small>CS</small></span></div>`).join('');
 const objectives=side=>{const s=teamStats(t.statistics,side);return `<div class="objectives ${side}"><span>DRAKES <b>${n(s.dragons)}</b></span><span>BARONS <b>${n(s.barons)}</b></span><span>HERALDS <b>${n(s.heralds)}</b></span>${s.grubs!==null?`<span>GRUBS <b>${s.grubs}</b></span>`:''}</div>`;};
 return `${header}<div class="objective-bars">${objectives('blue')}${objectives('red')}</div><div class="league-bug"><img src="assets/shark.png" alt=""><span>${esc(context.league)}</span></div>${settings.scoreboard||variant==='scoreboard'?`<section class="scoreboard"><div class="scoreboard-heading"><strong>${esc(context.blue.name)}</strong><span>GAME ${context.game}</span><strong>${esc(context.red.name)}</strong></div><div class="scoreboard-teams"><div>${rows('blue')}</div><div>${rows('red')}</div></div></section>`:''}`;
}
