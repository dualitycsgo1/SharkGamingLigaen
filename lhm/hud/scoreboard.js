import {champions} from '../../public/champions.js';
import {pairPlayers,teamStats,roleId,serverOrigin} from './model.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const number=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.floor(value):'—';
const gold=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?`${(value/1000).toFixed(1)}k`:'—';
const roles=['top','jungle','mid','bot','support'];
const rank=player=>{const index=roles.indexOf(roleId(player.role));return index<0?roles.length:index;};
const identity=player=>String(player.riotId||(player.riotIdGameName?`${player.riotIdGameName}#${player.riotIdTagLine||''}`:player.summonerName)||player.championName||'').trim().normalize('NFC').toLocaleLowerCase('en-US');

function teamLogo(team,origin){
 const path=team?.logo;
 if(!origin||typeof path!=='string'||!/^\/assets\/(?:[\w.-]+\/)*[\w.-]+\.(?:png|jpg|webp|svg)$/.test(path)||path.split('/').includes('..'))return '';
 return `<img class="scoreboard__team-logo" data-key="team-logo-image" src="${esc(origin+path)}" alt="">`;
}

function playerRow(player,side,index,origin){
 const id=player?`${side}:${identity(player)||'slot-'+index}`:`${side}:empty-${index}`;
 const role=roleId(player?.role);
 const champion=player?.championName||'';
 const fullTag=String(player?.tag||'—');
 const tag=fullTag.split('#')[0].trim()||fullTag;
 const championId=Object.hasOwn(champions,champion)?champions[champion]:null;
 const portrait=championId&&origin?`<img class="scoreboard__portrait-image" data-key="portrait-image" src="${esc(origin)}/champions/${championId}/icon" alt="">`:'';
 const cell=(key,value)=>`<span class="scoreboard__stat scoreboard__stat--${key}" role="cell" data-key="${key}">${number(value)}</span>`;
 return `<div class="scoreboard__row${player?.isDead?' is-dead':''}${player?'':' is-empty'}" role="row" data-key="player:${esc(id)}" style="--scoreboard-row-delay:${20+index*28}ms">
  <span class="scoreboard__role" role="cell" data-key="role">${role?`<img data-key="role-image" src="assets/roles/${role}.png" alt="${esc(role.toUpperCase())}">`:'<span class="scoreboard__role-empty" aria-hidden="true">—</span>'}</span>
  <span class="scoreboard__portrait" role="cell" data-key="portrait">${portrait}<span class="scoreboard__level" data-key="level">${number(player?.level)}</span><span class="scoreboard__death-mark" data-key="death-mark" aria-hidden="true">×</span></span>
  <span class="scoreboard__identity" role="cell" data-key="identity"><strong class="scoreboard__tag" data-key="tag" title="${esc(fullTag)}">${esc(tag)}</strong><span class="scoreboard__champion-name" data-key="champion-name"><span class="scoreboard__death-label" data-key="death-label">DEAD</span><span data-key="champion-text">${esc(champion||'AFVENTER DATA')}</span></span></span>
  ${cell('kills',player?.scores?.kills)}${cell('deaths',player?.scores?.deaths)}${cell('assists',player?.scores?.assists)}${cell('cs',player?.scores?.creepScore)}
 </div>`;
}

export function renderScoreboard({context,telemetry,server}){
 if(!context?.blue||!context?.red)return '';
 let origin='';try{origin=serverOrigin(server);}catch{/* Missing server leaves text and statistics readable. */}
 const players=pairPlayers(telemetry?.players,context);
 const team=side=>{
  const info=context[side],stats=teamStats(telemetry?.statistics,side);
  const roster=players.filter(player=>player.side===side).sort((a,b)=>rank(a)-rank(b)||identity(a).localeCompare(identity(b))).slice(0,5);
  const mark=teamLogo(info,origin)||`<span class="scoreboard__team-initials" data-key="team-initials">${esc((info.short||info.name||'').slice(0,3))}</span>`;
  const label=(key,text)=>`<span class="scoreboard__column scoreboard__column--${key}" role="columnheader" data-key="column:${key}">${text}</span>`;
  return `<section class="scoreboard__team scoreboard__team--${side}" data-key="team:${side}" aria-label="${esc(info.name)}">
   <header class="scoreboard__team-header" data-key="team-header"><span class="scoreboard__team-mark" data-key="team-mark">${mark}</span><strong class="scoreboard__team-name" data-key="team-name">${esc(info.name)}</strong><span class="scoreboard__team-total scoreboard__team-total--gold" data-key="team-gold"><b data-key="value">${gold(stats.gold)}</b><span data-key="label">GOLD</span></span><span class="scoreboard__team-total scoreboard__team-total--kills" data-key="team-kills"><b data-key="value">${number(stats.kills)}</b><span data-key="label">KILLS</span></span></header>
   <div class="scoreboard__roster" role="table" aria-label="${esc(info.name)} spillere" data-key="roster"><div class="scoreboard__columns" role="row" data-key="columns"><span class="scoreboard__column scoreboard__column--player" role="columnheader" data-key="column:player">PLAYER</span>${label('kills','K')}${label('deaths','D')}${label('assists','A')}${label('cs','CS')}</div><div role="rowgroup" data-key="players">${Array.from({length:5},(_,index)=>playerRow(roster[index],side,index,origin)).join('')}</div></div>
  </section>`;
 };
 return `<section class="scoreboard" data-key="scoreboard" aria-label="Scoreboard"><div class="scoreboard__strap" data-key="strap"><span data-key="league">${esc(context.league)}</span><strong data-key="title">MATCH STATISTICS</strong><span data-key="game">GAME ${number(context.game)}</span></div><div class="scoreboard__teams" data-key="teams">${team('blue')}${team('red')}</div></section>`;
}
