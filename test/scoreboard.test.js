import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderScoreboard} from '../lhm/hud/scoreboard.js';

const context={league:'1. Division',game:2,blue:{id:'b',name:'Blue Team',short:'BLU',logo:'/assets/teams/blue.png',players:[{name:'Top Tag',inGameName:'Top Account#EUW',role:'TOP'},{name:'Mid Tag',inGameName:'Mid Account',role:'MID'}]},red:{id:'r',name:'Red Team',short:'RED',logo:'/assets/teams/red.png',players:[]}};
const players=[{team:'ORDER',riotId:'Top Account#EUW',summonerName:'Top Account',championName:'Aatrox',level:12,scores:{kills:3,deaths:1,assists:7,creepScore:156}},{team:'ORDER',summonerName:'Mid Account',championName:'Ahri',level:13,isDead:true,scores:{kills:4,deaths:2,assists:3,creepScore:172}},{team:'CHAOS',summonerName:'Opponent',championName:'Jinx',level:11,position:'BOTTOM',scores:{kills:2,deaths:3,assists:4,creepScore:148}}];
const telemetry={players,statistics:{blue:{gold:35100,kills:12},red:{gold:32900,kills:9}}};
const render=(extra={})=>renderScoreboard({context,telemetry,server:'http://127.0.0.1:3000',...extra});
const inventory=(...owned)=>Array.from({length:7},(_,slot)=>owned.find(item=>item.slot===slot)||null);
const inventoryPlayer=(items,extra={})=>({...players[0],items,...extra});
const rowFor=(html,key='blue:top account#euw')=>html.split(`data-key="player:${key}"`)[1]?.split('</div>')[0]||'';

test('Scoreboard renders mirrored teams, five rows each and separate live statistic columns',()=>{
 const html=render();
 assert.match(html,/<section class="scoreboard" data-key="scoreboard"/);
 assert.equal((html.match(/class="scoreboard__row[ "]/g)||[]).length,10);
 assert.equal((html.match(/data-key="team:(?:blue|red)"/g)||[]).length,2);
 for(const [key,label] of [['kills','K'],['deaths','D'],['assists','A'],['cs','CS']])assert.equal((html.match(new RegExp(`data-key="column:${key}">${label}</span>`,'g'))||[]).length,2);
 assert.match(html,/data-key="kills">3<\/span>/);
 assert.match(html,/data-key="deaths">1<\/span>/);
 assert.match(html,/data-key="assists">7<\/span>/);
 assert.match(html,/data-key="cs">156<\/span>/);
 assert.match(html,/class="scoreboard__row is-dead"/);
 assert.match(html,/\/champions\/Aatrox\/icon/);
 assert.match(html,/assets\/roles\/top\.png/);
 assert.ok(html.indexOf('Top Tag')<html.indexOf('Mid Tag'));
});

test('Bottom scoreboard omits the team and match metadata already present in the top bar',()=>{
 const html=render();
 assert.doesNotMatch(html,/Blue Team|Red Team|1\. Division|GAME 2|MATCH STATISTICS|PLAYER \/ ITEMS|GOLD|KILLS/);
 assert.doesNotMatch(html,/scoreboard__strap|scoreboard__team-header|scoreboard__team-logo|team-gold|team-kills|\/assets\/teams\//);
 const changed=render({context:{...context,league:'Another division',game:8,blue:{...context.blue,name:'Different blue',short:'NEW',logo:'/assets/teams/new.png'},red:{...context.red,name:'Different red'}},telemetry:{...telemetry,statistics:{blue:{gold:90000,kills:50},red:{gold:85000,kills:40}}}});
 assert.equal(changed,html);
});

test('Live player keys and order remain stable across API reordering and changing scores',()=>{
 const keys=html=>[...html.matchAll(/data-key="player:([^"]+)"/g)].map(match=>match[1]);
 const next=render({telemetry:{...telemetry,players:[...players].reverse().map(player=>({...player,scores:{...player.scores,kills:20}}))}});
 assert.deepEqual(keys(next),keys(render()));
 assert.match(next,/data-key="kills">20<\/span>/);
 assert.match(next,/data-key="portrait-image" src="http:\/\/127\.0\.0\.1:3000\/champions\/Ahri\/icon"/);
});

test('Absent telemetry stays unknown and preserves five empty rows per side',()=>{
 const html=render({telemetry:null});
 assert.equal((html.match(/class="scoreboard__row is-empty"/g)||[]).length,10);
 assert.equal((html.match(/data-key="(?:kills|deaths|assists|cs)">—</g)||[]).length,40);
 assert.doesNotMatch(html,/data-key="(?:kills|deaths|assists|cs)">0</);
 assert.equal(renderScoreboard({context:null}), '');
});

test('Compact scoreboard shows the nickname while retaining the complete Riot identity',()=>{
 const nickname='Quietscheentchen',tag=nickname+'#9518';
 const html=render({telemetry:{players:[{team:'ORDER',riotId:tag,championName:'Aatrox'}]}});
 assert.match(html,new RegExp(`data-key="tag" title="${tag}">${nickname}</strong>`));
 assert.match(html,/data-key="player:blue:quietscheentchen#9518"/);
 const alias=render({context:{...context,blue:{...context.blue,players:[{name:'Broadcast Name',inGameName:tag,role:'TOP'}]}},telemetry:{players:[{team:'ORDER',riotId:tag,championName:'Aatrox'}]}});
 assert.match(alias,/data-key="tag" title="Broadcast Name">Broadcast Name<\/strong>/);
});

test('Untrusted names are escaped and image sources are limited to known local assets and champions',()=>{
 const malicious='<img src=x onerror="bad()">';
 const html=render({context:{...context,league:malicious,blue:{...context.blue,name:malicious,logo:'https://example.com/tracker.png',players:[]}},telemetry:{players:[{team:'ORDER',summonerName:malicious,championName:'constructor'}]}});
 assert.match(html,/&lt;img src=x onerror=&quot;bad\(\)&quot;&gt;/);
 assert.doesNotMatch(html,/<img src=x|src="https:\/\/example\.com|\/champions\/constructor|\/champions\/function/);
 const unsafe=render({context:{...context,blue:{...context.blue,logo:'/assets/../private.png'}},server:'javascript:bad()'});
 assert.doesNotMatch(unsafe,/src="javascript:|src="[^\"]*private\.png|\/champions\//);
});

test('Every scoreboard row has six item slots and a separate trinket, with local icons and stack counts',()=>{
 const items=inventory({itemID:1001,slot:0,count:1},{itemID:2003,slot:2,count:3},{itemID:3340,slot:6,count:0});
 const fullRoster=Array.from({length:10},(_,i)=>inventoryPlayer(items,{team:i<5?'ORDER':'CHAOS',riotId:`Player${i}#EUW`,summonerName:`Player${i}`}));
 const html=render({telemetry:{...telemetry,players:fullRoster}});
 assert.equal((html.match(/data-key="items"/g)||[]).length,10);
 assert.equal((html.match(/data-key="item-slot:/g)||[]).length,70);
 assert.equal((html.match(/scoreboard__item--trinket/g)||[]).length,10);
 assert.equal((html.match(/class="scoreboard__item-icon"/g)||[]).length,30);
 assert.match(html,/data-slot="2" data-item-id="2003"/);
 assert.match(html,/data-slot="6" data-item-id="3340"/);
 assert.match(html,/data-key="item-count" aria-hidden="true">3<\/span>/);
 assert.doesNotMatch(html,/data-key="item-count" aria-hidden="true">0<\/span>/);
 assert.match(html,/background-image:url\('assets\/items\/item\d+\.png'\)/);
 assert.doesNotMatch(html,/background-image:url\('https?:/);
 assert.match(html,/data-key="kills">3<\/span>/);
 assert.match(html,/data-key="cs">156<\/span>/);
});

test('Unknown inventory is visibly different from a known empty inventory, without inventing items',()=>{
 const unknown=rowFor(render({telemetry:{...telemetry,players:[inventoryPlayer(null)]}}));
 const empty=rowFor(render({telemetry:{...telemetry,players:[inventoryPlayer(inventory())]}}));
 assert.match(unknown,/scoreboard__items is-unknown/);
 assert.match(unknown,/ITEMS —/);
 assert.doesNotMatch(empty,/scoreboard__items is-unknown|ITEMS —/);
 for(const html of [unknown,empty]){
  assert.equal((html.match(/data-key="item-slot:/g)||[]).length,7);
  assert.doesNotMatch(html,/scoreboard__item-icon|data-item-id=/);
 }
});

test('Purchases, sales and slot moves replace only owned slot content while player and slot keys stay stable',()=>{
 const read=items=>rowFor(render({telemetry:{...telemetry,players:[inventoryPlayer(items)]}}));
 const before=read(inventory({itemID:1001,slot:0,count:1}));
 const moved=read(inventory({itemID:1001,slot:4,count:1},{itemID:2003,slot:1,count:2}));
 const sold=read(inventory());
 const keys=html=>[...html.matchAll(/data-key="item-slot:(\d)"/g)].map(match=>match[1]);
 assert.deepEqual(keys(before),keys(moved));assert.deepEqual(keys(moved),keys(sold));
 assert.match(before,/data-slot="0" data-item-id="1001"/);
 assert.match(moved,/data-slot="4" data-item-id="1001"/);
 assert.doesNotMatch(moved,/data-slot="0" data-item-id=/);
 assert.doesNotMatch(sold,/data-item-id=/);
});

test('Unmapped IDs remain visible as unknown icons, and untrusted item fields cannot choose an image or inject HTML',()=>{
 const items=inventory({itemID:2147483647,slot:0,count:65535,displayName:'<script>bad()</script>',icon:'https://evil.example/x.png'},{itemID:2003,slot:1,count:1});
 const html=rowFor(render({telemetry:{...telemetry,players:[inventoryPlayer(items,{isDead:true})]}}));
 assert.match(html,/is-unmapped/);
 assert.match(html,/Ukendt item \(2147483647\) × 65535/);
 assert.match(html,/data-key="item-fallback" aria-hidden="true">\?<\/span>/);
 assert.match(html,/data-key="item-count" aria-hidden="true">99\+<\/span>/);
 assert.match(html,/data-slot="1" data-item-id="2003"/);
 assert.doesNotMatch(html,/<script>|evil\.example|bad\(\)/);
});
