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

test('Fresh existing LHM CS refines each single CS inside the confirmed Riot bucket',()=>{
 const freshTiming={...timing,telemetryReceivedAt:9800};
 const snapshot={...actual,players:[{...b,scores:{...zero,creepScore:130}},{...a,scores:{...zero,creepScore:140}}]};
 for(let cs=140;cs<150;cs++){
  const frame={...telemetry,players:[{...a,scores:{...zero,creepScore:cs}},{...b,scores:{...zero,creepScore:137}}]};
  const next=withLivePlayerStats(frame,snapshot,freshTiming);
  assert.equal(next.players[0].scores.creepScore,cs);
  assert.equal(next.players[1].scores.creepScore,137,'Roster order must not mix player CS');
  assert.equal(snapshot.players[1].scores.creepScore,140,'Original bucket remains unchanged');
 }
 const frame={...telemetry,players:[{...a,scores:{...zero,creepScore:149}}]};
 snapshot.players[1].scores.creepScore=150;
 assert.equal(withLivePlayerStats(frame,snapshot,freshTiming).players[0].scores.creepScore,150,'A newer Riot bucket replaces older OCR');
 frame.players[0].scores.creepScore=151;
 assert.equal(withLivePlayerStats(frame,snapshot,freshTiming).players[0].scores.creepScore,151);
});

test('CS refinement rejects invalid OCR, outside-bucket values and stale or missing LHM timestamps',()=>{
 const snapshot={...actual,players:[{...a,scores:{...zero,creepScore:140}}]};
 const read=(cs,time={...timing,telemetryReceivedAt:9800},source=snapshot)=>withLivePlayerStats(
  {...telemetry,players:[{...a,scores:{...zero,creepScore:cs}}]},source,time
 ).players[0].scores.creepScore;
 for(const cs of [0,139,150,151,1400,-1,147.5,'147',null,undefined,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.equal(read(cs),140);
 for(const receipt of [undefined,0,7499,10001,NaN,Infinity,'9900'])assert.equal(read(147,{...timing,telemetryReceivedAt:receipt}),140);
 assert.equal(read(147,{...timing,telemetryReceivedAt:7500}),147);
 assert.equal(read(147),147);
 assert.equal(read(147,{...timing,telemetryReceivedAt:9800},{...snapshot,players:[{...a,scores:{...zero,creepScore:143}}]}),143,'An exact API value takes precedence');
 assert.equal(read(7,{...timing,telemetryReceivedAt:9800},{...snapshot,players:[{...a,scores:zero}]}),7,'The first bucket may contain valid single CS too');
});

test('CS OCR cannot bypass missing original data, identity guards or mismatched replay timelines',()=>{
 const frame={...telemetry,players:[{...a,scores:{...zero,creepScore:147}}]};
 const snapshot={...actual,players:[{...a,scores:{...zero,creepScore:140}}]};
 const freshTiming={...timing,telemetryReceivedAt:9800};
 for(const source of [null,{...snapshot,gameTime:1},{...snapshot,players:[]},
  {...snapshot,players:[{...snapshot.players[0],team:'CHAOS'}]},
  {...snapshot,players:[{...snapshot.players[0],championName:'Garen'}]},
  {...snapshot,players:[snapshot.players[0],snapshot.players[0]]},
  {...snapshot,players:[{...a,scores:{...zero,creepScore:null}}]}]){
  assert.equal(withLivePlayerStats(frame,source,freshTiming).players[0].scores.creepScore,null);
 }
 assert.equal(withLivePlayerStats(frame,snapshot,{...freshTiming,receivedAt:7000}).players[0].scores.creepScore,null);
 const replay={...frame,game:{gameTime:100}};
 const rewound={...snapshot,gameTime:100,players:[{...a,scores:{...zero,creepScore:10}}]};
 assert.equal(withLivePlayerStats(replay,rewound,freshTiming).players[0].scores.creepScore,10,'No remembered high CS survives a rewind');
});

const inventory=(...items)=>{
 const slots=Array(7).fill(null);
 for(const item of items)slots[item.slot]=item;
 return slots;
};

test('Inventory joins the correct player and replaces purchases, moves and sales without mutating inputs',()=>{
 const aItems=inventory({itemID:1001,slot:0,count:1},{itemID:2003,slot:4,count:2},{itemID:3340,slot:6,count:0});
 const bItems=inventory({itemID:1054,slot:2,count:1});
 const snapshot={...actual,players:[{...actual.players[0],items:bItems},{...actual.players[1],items:aItems}]};
 const input={...telemetry,players:[{...a,items:[{itemID:9999}]},b]};
 const fresh=withLivePlayerStats(input,snapshot,timing);
 assert.deepEqual(fresh.players[0].items,aItems);assert.deepEqual(fresh.players[1].items,bItems);
 assert.notEqual(fresh.players[0].items,aItems);assert.notEqual(fresh.players[0].items[0],aItems[0]);
 assert.equal(input.players[0].items[0].itemID,9999);
 const moved=inventory({itemID:3006,slot:3,count:1},{itemID:3364,slot:6,count:1});
 snapshot.players[1]={...snapshot.players[1],items:moved};
 assert.deepEqual(withLivePlayerStats(fresh,snapshot,timing).players[0].items,moved);
 snapshot.players[1]={...snapshot.players[1],items:inventory()};
 assert.deepEqual(withLivePlayerStats(fresh,snapshot,timing).players[0].items,Array(7).fill(null));
});

test('Unavailable, stale, wrong-game and unmatched inventories remain unknown, including older helpers',()=>{
 const items=inventory({itemID:1001,slot:0,count:1});
 const frame={...telemetry,players:[{...a,items}]};
 const fresh={...actual,players:[{...a,items}]};
 for(const [snapshot,time]of [[null,timing],[actual,timing],[fresh,{now:13000,receivedAt:9900}],[fresh,{now:9000,receivedAt:9900}],
  [{...fresh,gameTime:1},timing],[{...fresh,schema:2},timing],[{...fresh,players:[{...a,items,team:'CHAOS'}]},timing],
  [{...fresh,players:[{...a,items,championName:'Garen'}]},timing],[{...fresh,players:[{...a,items},{...a,items}]},timing]]){
  assert.equal(withLivePlayerStats(frame,snapshot,time).players[0].items,null);
 }
 assert.equal(frame.players[0].items[0].itemID,1001,'Source LHM telemetry was not mutated or used as fallback');
});

test('HUD rejects malformed wire inventories and keeps only numeric item fields',()=>{
 const item={itemID:1001,slot:0,count:1};
 const read=items=>withLivePlayerStats(telemetry,{...actual,players:[{...a,items}]},timing).players[0];
 const invalid=[[],[item],Array(8).fill(null),Array(7),
  inventory({...item,slot:0,itemID:'1001'}),inventory({...item,slot:0,itemID:0}),
  inventory({...item,slot:0,count:-1}),inventory({...item,slot:0,count:65536}),
  [{...item,slot:1},null,null,null,null,null,null],
  [{...item},null,null,null,null,null,{...item}]];
 for(const items of invalid)assert.equal(read(items).items,null);
 assert.deepEqual(read(inventory({...item,displayName:'<script>',icon:'https://evil.example/'})).items,inventory(item));
 assert.deepEqual(read(inventory()).items,Array(7).fill(null));
});
