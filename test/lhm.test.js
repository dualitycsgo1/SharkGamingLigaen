import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pairPlayers,teamStats,hudIdentity} from '../lhm/hud/model.js';
import {renderHud} from '../lhm/hud/render.js';
import {lolContext,lolMatchFromScene,migrateLolMatch} from '../lib/lol.js';
import {createLolBridge} from '../lib/lol-http.js';
import {defaults,apply} from '../lib/state.js';
import {parseLeague} from '../lib/leagues.js';
import {setupProduction} from '../lib/broadcast.js';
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
test('Setup supplies HUD metadata immediately and the next match replaces it without TAKE',()=>{
 const config=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
 const league=parseLeague(JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url))),config);
 const request={leagueId:league.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=2',interval:14,revision:0};
 const initial=defaults(),ready=setupProduction(initial,request,league,1000);
 assert.deepEqual(ready.program,initial.program);
 const first=lolContext(ready);
 assert.equal(first.blue.name,'Bikuben');assert.equal(first.red.name,'Abyssalis DK');assert.equal(first.game,2);
 assert.match(renderHud({context:first,server:'http://localhost:3000'}),/matchbar/);
 const live=apply(ready,{type:'take',channel:'studio',revision:ready.revision},2000);
 const match=league.matches.find(m=>m.id!==request.matchId);
 const next=setupProduction(live,{...request,matchId:match.id,revision:live.revision},league,3000);
 assert.deepEqual(next.program,live.program);
 assert.equal(lolContext(next).blue.id,match.team1Id);assert.equal(lolContext(next).red.id,match.team2Id);
 assert.notEqual(lolContext(next).id,first.id);
 next.preview.studio=defaults().preview.studio;next.program.studio=defaults().program.studio;
 assert.equal(lolContext(next).blue.id,match.team1Id);
 assert.equal(lolContext(initial),null);
});

test('HUD match edits apply without TAKE and survive graphics, unrelated previews and blackout',()=>{
 const state=defaults();
 const scene={...state.preview.studio,league:{id:'league',name:'Division',match:{id:'match',format:'BO3'},team1:blue,team2:red},score1:0,score2:1,swapSides:false};
 state.setup={leagueId:'league',matchId:'match',updatedAt:1000};state.setup.lol=lolMatchFromScene(state.setup,scene);state.preview.studio=scene;
 const swapped={...scene,game:2,swapSides:true,score1:1,score2:0,league:{...scene.league,team1:red,team2:blue}};
 let next=apply(state,{type:'stage',channel:'studio',revision:state.revision,scene:swapped});
 assert.deepEqual(next.program,state.program);
 assert.equal(lolContext(next).blue.id,'b');assert.equal(lolContext(next).red.id,'a');assert.equal(lolContext(next).blue.score,1);assert.equal(lolContext(next).game,2);
 const expected=lolContext(next);
 next=apply(next,{type:'stage',channel:'studio',revision:next.revision,scene:{...next.preview.studio,graphic:'clear'}});
 assert.deepEqual(lolContext(next),expected);
 const unrelated={...defaults().preview.studio,league:{...scene.league,match:{id:'other',format:'BO3'}}};
 for(const replacement of [unrelated,defaults().preview.studio]){
  next=apply(next,{type:'stage',channel:'studio',revision:next.revision,scene:replacement});
  for(const type of ['take','blackout'])next=apply(next,{type,channel:'studio',revision:next.revision});
  assert.deepEqual(lolContext(next),expected);
 }
 assert.equal(lolContext(state).blue.id,'a');
});

test('Legacy Setup migrates once from a matching preview or program and never adopts another match',()=>{
 const scene={league:{id:'league',name:'Division',match:{id:'match',format:'BO3'},team1:blue,team2:red},game:2,score1:1,score2:0};
 const legacy={...defaults(),setup:{leagueId:'league',matchId:'match',updatedAt:1000}};
 legacy.preview.studio=structuredClone(scene);legacy.program.studio={...structuredClone(scene),game:1};
 assert.equal(lolContext(legacy),null);
 assert.equal(migrateLolMatch(legacy),true);assert.equal(lolContext(legacy).game,2);
 const snapshot=structuredClone(legacy.setup.lol);
 legacy.preview.studio.league.team1.name='Changed preview';legacy.preview.studio.game=4;
 assert.equal(migrateLolMatch(legacy),false);assert.deepEqual(legacy.setup.lol,snapshot);
 delete legacy.setup.lol;legacy.preview.studio.league.match.id='different-match';
 assert.equal(migrateLolMatch(legacy),true);assert.equal(lolContext(legacy).game,1);
 delete legacy.setup.lol;legacy.program.studio.league.id='another-league';
 assert.equal(migrateLolMatch(legacy),false);assert.equal(lolContext(legacy),null);
 assert.equal(migrateLolMatch(defaults()),false);
});

test('Aliases use the Setup roster independently of Studio and retain revision checks',()=>{
 const scene={league:{id:'league',name:'Division',match:{id:'match',format:'BO3'},team1:blue,team2:red},game:1,score1:0,score2:1};
 const state={...defaults(),revision:2,setup:{leagueId:'league',matchId:'match'}};
 state.setup.lol=lolMatchFromScene(state.setup,scene);
 state.preview.studio.league={team1:{id:'outsider',players:[{name:'Name'}]}};
 const bridge=createLolBridge({getState:()=>state});
 try{
 const updated=bridge.updateAliases(state,{revision:2,aliases:{'a:Tag A':'New Account#EUW'}});
 assert.equal(lolContext(updated).blue.players[0].inGameName,'New Account#EUW');
 assert.equal(lolContext(updated).draft,undefined);assert.equal(lolContext({...state,setup:{...state.setup,leagueId:'other'}}),null);
 assert.throws(()=>bridge.updateAliases(state,{revision:1,aliases:{}}),/ændret/);
 assert.throws(()=>bridge.updateAliases(state,{revision:2,aliases:{'outsider:Name':'Account'}}),/Ugyldig/);
 }finally{bridge.close();}
});
