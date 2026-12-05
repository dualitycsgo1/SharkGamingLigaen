import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderScoreboard} from '../lhm/hud/scoreboard.js';

const context={league:'1. Division',game:2,blue:{id:'b',name:'Blue Team',short:'BLU',logo:'/assets/teams/blue.png',players:[{name:'Top Tag',inGameName:'Top Account#EUW',role:'TOP'},{name:'Mid Tag',inGameName:'Mid Account',role:'MID'}]},red:{id:'r',name:'Red Team',short:'RED',logo:'/assets/teams/red.png',players:[]}};
const players=[{team:'ORDER',riotId:'Top Account#EUW',summonerName:'Top Account',championName:'Aatrox',level:12,scores:{kills:3,deaths:1,assists:7,creepScore:156}},{team:'ORDER',summonerName:'Mid Account',championName:'Ahri',level:13,isDead:true,scores:{kills:4,deaths:2,assists:3,creepScore:172}},{team:'CHAOS',summonerName:'Opponent',championName:'Jinx',level:11,position:'BOTTOM',scores:{kills:2,deaths:3,assists:4,creepScore:148}}];
const telemetry={players,statistics:{blue:{gold:35100,kills:12},red:{gold:32900,kills:9}}};
const render=(extra={})=>renderScoreboard({context,telemetry,server:'http://127.0.0.1:3000',...extra});

test('Scoreboard renders mirrored teams, five rows each and separate live statistic columns',()=>{
 const html=render();
 assert.match(html,/<section class="scoreboard" data-key="scoreboard"/);
 assert.equal((html.match(/class="scoreboard__row[ "]/g)||[]).length,10);
 assert.equal((html.match(/data-key="team:(?:blue|red)"/g)||[]).length,2);
 assert.match(html,/data-key="team-gold"><b data-key="value">35\.1k/);
 assert.match(html,/data-key="kills">3<\/span>/);
 assert.match(html,/data-key="deaths">1<\/span>/);
 assert.match(html,/data-key="assists">7<\/span>/);
 assert.match(html,/data-key="cs">156<\/span>/);
 assert.match(html,/class="scoreboard__row is-dead"/);
 assert.match(html,/\/champions\/Aatrox\/icon/);
 assert.match(html,/assets\/roles\/top\.png/);
 assert.ok(html.indexOf('Top Tag')<html.indexOf('Mid Tag'));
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
 assert.match(html,/data-key="team-gold"><b data-key="value">—/);
 assert.match(html,/data-key="team-kills"><b data-key="value">—/);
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
