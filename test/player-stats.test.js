import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withLivePlayerStats} from '../lhm/hud/player-stats.js';
import {renderScoreboard} from '../lhm/hud/scoreboard.js';

const zero={kills:0,deaths:0,assists:0,creepScore:0,wardScore:0};
const a={riotId:'Player A#EUW',summonerName:'Player A',team:'ORDER',championName:'Ahri',scores:zero};
const b={riotId:'Player B#EUW',summonerName:'Player B',team:'CHAOS',championName:'Garen',scores:zero};
const telemetry={status:'IN_PROGRESS',game:{gameTime:900},players:[a,b]};
const actual={schema:1,gameTime:901,players:[{...b,scores:{kills:6,deaths:3,assists:4,creepScore:135,wardScore:3}},{...a,scores:{kills:4,deaths:2,assists:5,creepScore:147,wardScore:7}}]};
const timing={now:10000,receivedAt:9900};

test('Original game scores replace LHM OCR zeros by identity even when roster order differs',()=>{
 const next=withLivePlayerStats(telemetry,actual,timing);
 assert.deepEqual(next.players[0].scores,actual.players[1].scores);
 assert.deepEqual(next.players[1].scores,actual.players[0].scores);
 assert.equal(telemetry.players[0].scores.creepScore,0);
 assert.equal(next.players[0].championName,'Ahri');
 const html=renderScoreboard({context:{blue:{name:'A'},red:{name:'B'},game:1},telemetry:next,server:'http://localhost:3000'});
 assert.match(html,/data-key="kills">4</);assert.match(html,/data-key="cs">147</);
});

test('Stale, wrong timeline and unavailable scores stay unknown instead of false zeros',()=>{
 for(const [snapshot,time]of [[null,timing],[actual,{now:13000,receivedAt:9900}],[actual,{now:9000,receivedAt:9900}],[{...actual,gameTime:1},timing],[{...actual,schema:2},timing]]){
  const next=withLivePlayerStats(telemetry,snapshot,time);
  for(const player of next.players)assert.deepEqual(Object.values(player.scores),Array(5).fill(null));
 }
 const fresh=withLivePlayerStats(telemetry,{...actual,players:[{...a,scores:zero},b]},timing);
 assert.equal(fresh.players[0].scores.creepScore,0);
});

test('Ambiguous identities, wrong sides/champions and malformed scores never cross-match players',()=>{
 for(const players of [[{...a,team:'CHAOS'}],[{...a,championName:'Garen'}],[a,{...a}]])assert.equal(withLivePlayerStats(telemetry,{...actual,players},timing).players[0].scores.kills,null);
 const invalid={...a,scores:{kills:'4',deaths:-1,assists:Infinity,creepScore:12.5}};
 assert.deepEqual(Object.values(withLivePlayerStats(telemetry,{...actual,players:[invalid]},timing).players[0].scores),Array(5).fill(null));
 const legacy={...telemetry,players:[{...a,riotId:undefined}]};
 assert.equal(withLivePlayerStats(legacy,actual,timing).players[0].scores.creepScore,147);
 const ambiguous={...actual,players:[actual.players[1],{...actual.players[1],riotId:'Player A#ALT'}]};
 assert.equal(withLivePlayerStats(legacy,ambiguous,timing).players[0].scores.kills,null);
});
