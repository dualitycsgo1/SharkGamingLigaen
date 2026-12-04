import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderPlayerPanels} from '../lhm/hud/player-panels.js';

const context={blue:{id:'b',name:'Blue Team',short:'BLU',players:[{name:'Top Display',inGameName:'Top Account#EUW',role:'TOP'},{name:'Mid Display',inGameName:'Mid Account#EUW',role:'MID'}]},red:{id:'r',name:'Red Team',short:'RED',players:[]}};
const makePlayer=(team,name,position,championName='Ahri')=>({team,riotId:name,summonerName:name,riotIdGameName:name.split('#')[0],position,championName,level:12,isDead:false,respawnTimer:0,summonerSpells:{summonerSpellOne:{displayName:'闪现',rawDisplayName:'GeneratedTip_SummonerSpell_SummonerFlash_DisplayName'},summonerSpellTwo:{displayName:'Ignite',rawDisplayName:'GeneratedTip_SummonerSpell_SummonerDot_DisplayName'}}});
const players=[makePlayer('ORDER','Mid Account#EUW','MIDDLE'),makePlayer('CHAOS','Opponent#1234','BOTTOM','Jinx'),makePlayer('ORDER','Top Account#EUW','TOP','Aatrox')];
const render=(extra={})=>renderPlayerPanels({context,telemetry:{players},server:'http://127.0.0.1:3000',...extra});
const rowKeys=html=>[...html.matchAll(/<article[^>]+data-key="([^"]+)"/g)].map(match=>match[1]);

test('Side panels cover both teams with five stable role slots and matched display names',()=>{
 const html=render(),keys=rowKeys(html);
 assert.equal((html.match(/<aside class="player-panel player-panel--/g)||[]).length,2);
 assert.equal(keys.length,10);
 assert.deepEqual(keys.slice(0,5),['player:blue:top account#euw','empty:blue:jungle','player:blue:mid account#euw','empty:blue:bot','empty:blue:support']);
 assert.equal(keys[8],'player:red:opponent#1234');
 assert.match(html,/data-key="nickname" title="Top Display">Top Display</);
 assert.match(html,/data-key="nickname" title="Opponent">Opponent</);
 assert.doesNotMatch(html,/data-key="nickname"[^>]*>Opponent#1234</);
 assert.match(html,/\/champions\/Aatrox\/icon/);
 assert.equal((html.match(/data-key="spell:(?:one|two)"/g)||[]).length,20);
 assert.doesNotMatch(html,/READY|cooldown|health-bar|mana-bar/i);
});

test('Reordered live frames and changing stats retain identity keys and role order',()=>{
 const next=players.slice().reverse().map(player=>({...player,level:13,isDead:true,respawnTimer:21.1}));
 assert.deepEqual(rowKeys(render({telemetry:{players:next}})),rowKeys(render()));
 const missingTop=render({telemetry:{players:players.filter(player=>player.position!=='TOP')}});
 assert.equal(rowKeys(missingTop)[0],'empty:blue:top');
 assert.equal(rowKeys(missingTop)[2],'player:blue:mid account#euw');
});

test('Known raw spell IDs work with localized names and known display names are a limited fallback',()=>{
 const names={SummonerFlash:'Flash',SummonerDot:'Ignite',SummonerTeleport:'Teleport',SummonerSmite:'Smite',SummonerHaste:'Ghost',SummonerHeal:'Heal',SummonerBarrier:'Barrier',SummonerBoost:'Cleanse',SummonerExhaust:'Exhaust',SummonerSnowball:'Mark',SummonerMana:'Clarity'};
 for(const [id,name]of Object.entries(names)){
  const player=makePlayer('ORDER','A#EUW','TOP');
  player.summonerSpells={summonerSpellOne:{rawDisplayName:`GeneratedTip_SummonerSpell_${id}_DisplayName`,displayName:'本地化'},summonerSpellTwo:{displayName:name}};
  const html=render({telemetry:{players:[player]}});
  assert.equal((html.match(new RegExp(`src="assets/spells/${id}\\.png"`,'g'))||[]).length,2,id);
 }
 const player=makePlayer('ORDER','A#EUW','TOP');
 player.summonerSpells={summonerSpellOne:{rawDisplayName:'GeneratedTip_SummonerSpell_SummonerSmiteAvatarOffensive_DisplayName'},summonerSpellTwo:{displayName:'Unleashed Teleport'}};
 const html=render({telemetry:{players:[player]}});
 assert.match(html,/assets\/spells\/SummonerSmite\.png/);assert.match(html,/assets\/spells\/SummonerTeleport\.png/);
});

test('Death timers use current numeric telemetry and stop displaying a countdown when stale',()=>{
 const player={...players[0],isDead:true,respawnTimer:21.1};
 const fresh=render({telemetry:{players:[player]}});
 assert.match(fresh,/data-key="respawn-value">22<\/strong>/);
 assert.match(fresh,/data-key="respawn-label">RESPAWN</);
 const stale=render({telemetry:{players:[player]},stale:true});
 assert.match(stale,/data-key="respawn-value">DEAD<\/strong>/);assert.doesNotMatch(stale,/data-key="respawn-value">22</);assert.match(stale,/DATA FORÆLDEDE/);
 for(const respawnTimer of ['21',NaN,Infinity,-2,undefined])assert.match(render({telemetry:{players:[{...player,respawnTimer}]}}),/data-key="respawn-value">DEAD</);
 for(const isDead of [false,'false',null])assert.doesNotMatch(render({telemetry:{players:[{...player,isDead}]}}),/class="player-panel__row is-dead"|data-key="respawn-value">22</);
});

test('Malformed and missing data leave opaque empty slots without creating players or stats',()=>{
 for(const telemetry of [null,{}, {players:null},{players:{}},{players:[null,0,false,[],{}, {team:'UNKNOWN',championName:'Ahri'}]}]){
  const html=render({telemetry});assert.equal(rowKeys(html).length,10);assert.equal((html.match(/class="player-panel__row is-empty"/g)||[]).length,10);
 }
 assert.equal(renderPlayerPanels(), '');
 assert.equal(renderPlayerPanels({context:{blue:{},red:null}}),'');
 assert.doesNotThrow(()=>render({context:{blue:{name:'Blue',players:{}},red:{name:'Red',players:[null,5,false]}}}));
});

test('Names and spell labels are escaped; unknown champions and spells never become image URLs',()=>{
 const bad='<img src=x onerror="bad()">';
 const player={...makePlayer('ORDER',bad+'#EUW','TOP','constructor'),summonerSpells:{summonerSpellOne:{rawDisplayName:'../../private',displayName:bad},summonerSpellTwo:{displayName:'未知技能'}}};
 const html=render({context:{blue:{name:bad,short:bad,players:[]},red:context.red},telemetry:{players:[player]}});
 assert.match(html,/&lt;img src=x onerror=&quot;bad\(\)&quot;&gt;/);
 assert.doesNotMatch(html,/<img src=x|\/champions\/constructor|assets\/spells\/\.\.|assets\/spells\/未知/);
 assert.equal((html.match(/class="player-panel__spell is-unknown"/g)||[]).length,20);
 assert.doesNotMatch(render({server:'javascript:bad()'}),/src="javascript:|\/champions\//);
});

test('Duplicate records do not produce duplicate DOM keys and names on opposite sides stay separate',()=>{
 const same=makePlayer('ORDER','Shared#EUW','TOP');
 const html=render({telemetry:{players:[same,{...same},makePlayer('CHAOS','Shared#EUW','TOP','Garen')]}});
 const keys=rowKeys(html);assert.equal(new Set(keys).size,10);
 assert.ok(keys.includes('player:blue:shared#euw:Ahri'));assert.ok(keys.includes('player:red:shared#euw'));
});
