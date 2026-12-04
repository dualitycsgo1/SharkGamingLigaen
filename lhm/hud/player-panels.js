import {champions} from '../../public/champions.js';
import {pairPlayers,roleId,serverOrigin} from './model.js';

const sides=['blue','red'],roles=['top','jungle','mid','bot','support'];
const text=value=>typeof value==='string'?value:'';
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const number=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.floor(value):'—';
const identity=player=>{
 const name=text(player.riotId)||(text(player.riotIdGameName)?`${player.riotIdGameName}#${text(player.riotIdTagLine)}`:text(player.summonerName));
 return (name||text(player.championName)).trim().normalize('NFC').toLocaleLowerCase('en-US');
};
const spellNames={SummonerFlash:'Flash',SummonerDot:'Ignite',SummonerTeleport:'Teleport',SummonerSmite:'Smite',SummonerHaste:'Ghost',SummonerHeal:'Heal',SummonerBarrier:'Barrier',SummonerBoost:'Cleanse',SummonerExhaust:'Exhaust',SummonerSnowball:'Mark',SummonerMana:'Clarity'};
const spellIds=new Map(Object.keys(spellNames).map(id=>[id.toLowerCase(),id]));
for(const alias of ['SummonerSmiteAvatarOffensive','SummonerSmiteAvatarDefensive','SummonerSmiteAvatarUtility','S5_SummonerSmitePlayerGanker','S5_SummonerSmiteDuel'])spellIds.set(alias.toLowerCase(),'SummonerSmite');
spellIds.set('summonerteleportupgrade','SummonerTeleport');
const displaySpells=new Map(Object.entries(spellNames).map(([id,name])=>[name.toLowerCase(),id]));
displaySpells.set('unleashed teleport','SummonerTeleport');displaySpells.set('snowball','SummonerSnowball');

function summonerSpell(spell,key){
 const value=record(spell)?spell:{};
 const raw=text(value.rawDisplayName).trim().replace(/^GeneratedTip_SummonerSpell_/i,'').replace(/_DisplayName$/i,'').toLowerCase();
 const id=spellIds.get(raw)||displaySpells.get(text(value.displayName).trim().toLowerCase());
 const label=text(value.displayName)||(id?spellNames[id]:'Ukendt summoner spell');
 return `<span class="player-panel__spell${id?'':' is-unknown'}" data-key="spell:${key}" title="${esc(label)}">${id?`<img data-key="spell-icon" src="assets/spells/${id}.png" alt="${esc(label)}">`:'<span data-key="spell-placeholder" aria-label="Ukendt summoner spell">?</span>'}</span>`;
}

function orderedSlots(players,side){
 const team=players.filter(player=>player.side===side&&identity(player)).sort((a,b)=>identity(a).localeCompare(identity(b))||text(a.championName).localeCompare(text(b.championName)));
 const counts=new Map();for(const player of team)counts.set(identity(player),(counts.get(identity(player))||0)+1);
 const used=new Set(),entries=[];
 for(const player of team){
  const name=identity(player),key=counts.get(name)>1?`${name}:${text(player.championName)}`:name;
  if(used.has(key))continue;
  used.add(key);entries.push({player,key:`player:${side}:${key}`});
 }
 const slots=Array(5).fill(null),unassigned=[];
 for(const entry of entries){
  const index=roles.indexOf(roleId(entry.player.role));
  if(index>=0&&!slots[index])slots[index]=entry;else unassigned.push(entry);
 }
 for(let index=0;index<slots.length;index++)if(!slots[index]&&unassigned.length)slots[index]=unassigned.shift();
 return slots;
}

function playerRow(entry,side,index,origin,stale){
 const player=entry?.player,role=player?roleId(player.role):roles[index];
 const champion=text(player?.championName),championId=Object.hasOwn(champions,champion)?champions[champion]:null;
 const nickname=player?(player.matched?text(player.tag):text(player.riotIdGameName)||text(player.tag)).split('#')[0]||'—':'—';
 const dead=player?.isDead===true;
 const timer=player?.respawnTimer;
 const hasTimer=dead&&!stale&&typeof timer==='number'&&Number.isFinite(timer)&&timer>=0;
 const key=entry?.key||`empty:${side}:${roles[index]}`;
 const portrait=championId&&origin?`<img class="player-panel__champion" data-key="champion-image" src="${esc(origin)}/champions/${championId}/icon" alt="${esc(champion)}">`:'<span class="player-panel__portrait-empty" data-key="portrait-placeholder" aria-hidden="true">—</span>';
 return `<article class="player-panel__row${dead?' is-dead':''}${player?'':' is-empty'}" data-key="${esc(key)}" aria-label="${esc(player?`${nickname}${champion?', '+champion:''}${dead?', dead':''}`:'Afventer spillerdata')}">
  <div class="player-panel__identity" data-key="identity"><span class="player-panel__role" data-key="role">${role?`<img data-key="role-image" src="assets/roles/${role}.png" alt="${esc(role.toUpperCase())}">`:'<span data-key="role-placeholder" aria-hidden="true">—</span>'}</span><strong class="player-panel__nickname${nickname.length>14?' is-long':''}" data-key="nickname" title="${esc(nickname)}">${esc(nickname)}</strong></div>
  <div class="player-panel__body" data-key="body"><span class="player-panel__portrait" data-key="portrait">${portrait}<span class="player-panel__death" data-key="death-state" aria-hidden="${dead?'false':'true'}"><strong data-key="respawn-value">${dead?(hasTimer?Math.ceil(timer):'DEAD'):''}</strong><span data-key="respawn-label">${hasTimer?'RESPAWN':''}</span></span><span class="player-panel__level" data-key="level" aria-label="Level ${number(player?.level)}">${number(player?.level)}</span></span><span class="player-panel__spells" data-key="spells">${summonerSpell(player?.summonerSpells?.summonerSpellOne,'one')}${summonerSpell(player?.summonerSpells?.summonerSpellTwo,'two')}</span></div>
 </article>`;
}

export function renderPlayerPanels({context,telemetry,server,stale=false}={}){
 if(!record(context?.blue)||!record(context?.red))return '';
 let origin='';try{origin=serverOrigin(server);}catch{/* Unknown server leaves the opaque player panels and text intact. */}
 const safeContext=Object.fromEntries(sides.map(side=>[side,{...context[side],players:Array.isArray(context[side].players)?context[side].players.filter(record):[]} ]));
 const source=Array.isArray(telemetry?.players)?telemetry.players.filter(record):[];
 const players=pairPlayers(source,safeContext);
 return `<div class="player-panels${stale?' is-stale':''}" data-key="player-panels">${sides.map(side=>{
  const team=context[side],slots=orderedSlots(players,side);
  return `<aside class="player-panel player-panel--${side}" data-key="player-panel:${side}" aria-label="${esc(text(team.name)||side)} spillere"><header class="player-panel__header" data-key="header"><span data-key="team-label">${esc(text(team.short)||text(team.name)||side.toUpperCase())}</span><i class="player-panel__connection" data-key="connection" aria-label="${stale?'Forældede data':'Spildata'}"></i></header><div class="player-panel__players" data-key="players">${slots.map((entry,index)=>playerRow(entry,side,index,origin,!!stale)).join('')}</div><footer class="player-panel__footer" data-key="footer">${stale?'<span data-key="stale-label">DATA FORÆLDEDE</span>':''}</footer></aside>`;
 }).join('')}</div>`;
}
