import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pairPlayers,teamStats,hudIdentity} from '../lhm/hud/model.js';
import {renderHud} from '../lhm/hud/render.js';
import {lolContext} from '../lib/lol.js';
import {createLolBridge} from '../lib/lol-http.js';
const blue={id:'a',name:'Blue',short:'BLU',score:0,players:[{name:'Tag A',inGameName:'Account A#EUW',role:'TOP'},{name:'Tag B',inGameName:'Account B',role:'MID'}]};
const red={id:'b',name:'Red',score:1,players:[]};
const context={blue,red,game:1,format:'BO3',league:'Division'};
test('Player tags follow identity and champion across reordered API frames',()=>{
 const live=[{team:'ORDER',summonerName:'Account B',championName:'Ahri'},{team:'ORDER',summonerName:'Account A',championName:'Aatrox'}];
 const paired=pairPlayers(live,context);assert.equal(paired[0].tag,'Tag B');assert.equal(paired[1].tag,'Tag A');assert.equal(paired[1].championName,'Aatrox');
 assert.equal(pairPlayers([...live].reverse(),context)[0].tag,'Tag A');
 assert.equal(pairPlayers([{...live[0],team:'CHAOS'}],context)[0].matched,false);
});
test('Ambiguous short Riot IDs and duplicate aliases never guess a player',()=>{
 const live=[{team:'ORDER',summonerName:'Account A'},{team:'CHAOS',summonerName:'Account A'}];
 assert.ok(pairPlayers(live,context).every(p=>!p.matched));
 const duplicate={...context,blue:{...blue,players:[blue.players[1],blue.players[1]]}};
 assert.equal(pairPlayers([{team:'ORDER',summonerName:'Account B'}],duplicate)[0].matched,false);
});
test('Game statistics preserve missing values and use LHM structure ownership',()=>{
 assert.deepEqual(teamStats(null,'blue'),{kills:null,gold:null,towers:null,dragons:null,barons:null,heralds:null,grubs:null});
 const stats=teamStats({blue:{kills:0,gold:45000,turretsDestroyed:2,dragons:[1,2]},red:{turretsDestroyed:6}},'blue');
 assert.equal(stats.kills,0);assert.equal(stats.towers,6);assert.equal(stats.gold,45000);assert.equal(stats.dragons,2);
});
test('HUD draft uses API champion and matched tag; text is escaped',()=>{
 const c={...context,blue:{...blue,players:[{name:'<script>',inGameName:'Account B',role:'MID'}]}};
 const html=renderHud({context:c,server:'http://localhost:3000',telemetry:{status:'CHAMP_SELECT',picks:{myTeam:[{championId:103,summonerName:'Account B'}],theirTeam:[]}}});
 assert.match(html,/champions\/Ahri\/portrait/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.equal(renderHud({context:c,settings:{hidden:true}}),'');
 assert.deepEqual(hudIdentity('/huds/shark/'),{name:'shark',isDev:false});
});
test('Metadata comes only from the taken match; aliases are revision and roster restricted',()=>{
 const scene={league:{id:'league',name:'Division',match:{id:'match',format:'BO3'},team1:blue,team2:red},game:1,score1:0,score2:1};
 const state={revision:2,setup:{leagueId:'league',matchId:'match'},preview:{studio:scene},program:{studio:scene}};
 const bridge=createLolBridge({getState:()=>state});
 try{
 const updated=bridge.updateAliases(state,{revision:2,aliases:{'a:Tag A':'New Account#EUW'}});
 assert.equal(lolContext(updated).blue.players[0].inGameName,'New Account#EUW');
 assert.equal(lolContext(updated).draft,undefined);assert.equal(lolContext({...state,setup:{leagueId:'other',matchId:'match'}}),null);
 assert.throws(()=>bridge.updateAliases(state,{revision:1,aliases:{}}),/ændret/);
 assert.throws(()=>bridge.updateAliases(state,{revision:2,aliases:{'outsider':'Name'}}),/Ugyldig/);
 }finally{bridge.close();}
});
