import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDraftClock,readDraftClock,draftPickLocks} from '../public/draft-clock.js';
import {applyDraftBridge} from '../lib/draft-bridge.js';
import {defaults,draftFields,fromDrafter,apply} from '../lib/state.js';
import {outputState} from '../lib/output-state.js';
import {writeDraftImport,readDraftFormLocks} from '../public/draft-form.js';
import {readFileSync} from 'node:fs';
import {parseLeague} from '../lib/leagues.js';
import {setupProduction} from '../lib/broadcast.js';

const clock={side:'red',action:'ban',slot:3,remaining:27};
const input=()=>({team1:'Blue',team2:'Red',phase:'PICK / BAN',bluePicks:['Ahri','','','',''],redPicks:Array(5).fill(''),blueBans:Array(5).fill(''),redBans:Array(5).fill(''),bluePickLocks:[false,false,false,false,false],redPickLocks:Array(5).fill(false),draftClock:clock});
function state(){
 const s=defaults();
 for(const bus of ['preview','program'])Object.assign(s[bus].studio,{...input(),draftClock:null,source:'bridge',room:'selected-room',game:1,follow:true});
 return s;
}
const payload=(data=input(),extra={})=>({room:'selected-room',game:1,data,...extra});

test('Observed draft seconds stay unchanged between samples and expire without a new observation',()=>{
 const value=createDraftClock({...clock,receivedAt:999999999,privateField:'excluded'},1000);
 assert.deepEqual(value,{...clock,receivedAt:1000});
 assert.deepEqual(readDraftClock(value,6000),value);
 assert.equal(readDraftClock(value,6001),null);
 assert.equal(readDraftClock(value,999),null);
 assert.equal(readDraftClock(value,NaN),null);
 for(const bad of [{side:'both'},{action:'roleConfirm'},{slot:5},{slot:-1},{slot:1.5},{remaining:'27'},{remaining:601},{remaining:-1},{remaining:Infinity}])assert.equal(createDraftClock({...clock,...bad},1000),null);
 assert.equal(createDraftClock(clock,0),null);
 assert.equal(createDraftClock({...clock,remaining:0},1000).remaining,0);
});

test('Only explicit valid pick confirmations survive; legacy and malformed metadata stay unknown',()=>{
 const picks=['Ahri','','Garen','',''];
 assert.deepEqual(draftPickLocks([true,true,false,null,null],picks),[true,null,false,null,null]);
 for(const value of [undefined,[],Array(5),[true,false,null,null,'true']])assert.deepEqual(draftPickLocks(value,picks),Array(5).fill(null));
 const {bluePickLocks,redPickLocks,draftClock,...legacy}=input();
 const normalized=draftFields(legacy,1000);
 assert.equal(normalized.draftClock,null);assert.deepEqual(normalized.bluePickLocks,Array(5).fill(null));
 const imported=fromDrafter({draftData:{blueName:'Blue',redName:'Red',bluePick1:'Ahri',redPick1:'Garen'}});
 assert.equal(imported.bluePickLocks[0],true);assert.equal(imported.redPickLocks[0],true);assert.equal(imported.draftClock,null);
});

test('Clock changes and repeated heartbeats preserve editor revision, while picks and locks increment it',()=>{
 const before=state(),next=applyDraftBridge(before,payload(),1000);
 assert.equal(next.revision,before.revision);assert.equal(next.preview.studio.draftClock.receivedAt,1000);
 assert.equal(next.preview.studio.draftObservedAt,1000);
 assert.equal(before.preview.studio.draftClock,null,'Inputs remain unchanged');
 const tick=applyDraftBridge(next,payload({...input(),draftClock:{...clock,remaining:26}}),2000);
 assert.equal(tick.revision,next.revision);assert.equal(tick.program.studio.draftClock.remaining,26);
 assert.equal(tick.program.studio.draftObservedAt,2000);
 const lock=applyDraftBridge(tick,payload({...input(),bluePickLocks:[true,false,false,false,false]}),3000);
 assert.equal(lock.revision,tick.revision+1);
 const changed=applyDraftBridge(lock,payload({...input(),bluePicks:['Garen','','','','']}),4000);
 assert.equal(changed.revision,lock.revision+1);
 const heartbeat=applyDraftBridge(changed,payload({...input(),bluePicks:['Garen','','','','']}),5000);
 assert.equal(heartbeat.revision,changed.revision);
 // A producer can still stage against the revision they opened before clock ticks.
 assert.doesNotThrow(()=>apply(tick,{type:'stage',channel:'studio',revision:before.revision,scene:before.preview.studio}));
});

test('Room, game and follow gating prevent clock or lock metadata crossing broadcasts',()=>{
 const base=state();base.program.studio.follow=false;
 const next=applyDraftBridge(base,payload(),1000);
 assert.equal(next.preview.studio.draftClock.side,'red');assert.equal(next.program.studio.draftClock,null);
 for(const extra of [{room:'other-room'},{game:2}]){
  const ignored=applyDraftBridge(base,payload(input(),extra),1000);
  assert.deepEqual(ignored.preview,base.preview);assert.deepEqual(ignored.program,base.program);
 }
 const {bluePickLocks,redPickLocks,draftClock,...legacy}=input();
 const old=applyDraftBridge(next,payload(legacy),2000);
 assert.equal(old.preview.studio.draftClock,null);assert.deepEqual(old.preview.studio.bluePickLocks,Array(5).fill(null));
 const forged=applyDraftBridge(base,payload({...input(),draftClock:{...clock,receivedAt:99999999,secret:'excluded'}}),1500);
 assert.deepEqual(forged.preview.studio.draftClock,{...clock,receivedAt:1500});
 const stamped=applyDraftBridge(base,payload({...input(),draftClock:null,draftObservedAt:999999999}),1600);
 assert.equal(stamped.preview.studio.draftObservedAt,1600,'Only server receipt stamps live observations, even without an active timer');
});

test('Public projection allowlists timer metadata and expires it even while unrelated SSE heartbeats continue',()=>{
 const s=applyDraftBridge(state(),payload(),1000);
 s.program.studio.draftClock.privateField='private';
 const fresh=outputState(s,{channel:'studio',now:5000}).program.studio;
 assert.deepEqual(fresh.draftClock,{...clock,receivedAt:1000});
 assert.equal(fresh.draftObservedAt,1000);
 assert.equal(outputState(s,{channel:'studio',now:6001}).program.studio.draftClock,null);
 assert.equal(outputState(s,{channel:'studio',now:6001}).program.studio.draftObservedAt,1000,'SSE serialization must not renew upstream freshness');
 assert.equal(Object.hasOwn(fresh,'room'),false);
 assert.equal(readDraftClock(fresh.draftClock,6001),null,'A disconnected browser also expires its last frame locally');
});

test('Changing the game or setting up again clears prior timer and confirmation metadata',()=>{
 const config=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
 const league=parseLeague(JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url))),config);
 const request={leagueId:config.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/selected-room?game=1',revision:0};
 let s=setupProduction(defaults(),request,league,1000);
 s=applyDraftBridge(s,payload({...input(),bluePickLocks:[true,false,false,false,false]}),1100);
 assert.equal(s.preview.studio.draftClock.remaining,27);
 assert.equal(s.preview.studio.bluePickLocks[0],true);
 const game=apply(s,{type:'series-game',channel:'studio',game:2,revision:s.revision},1200);
 assert.equal(game.preview.studio.draftClock,null);assert.deepEqual(game.preview.studio.bluePickLocks,Array(5).fill(null));
 assert.equal(game.preview.studio.draftObservedAt,0);
 const setup=setupProduction(s,{...request,revision:s.revision},league,1300);
 assert.equal(setup.preview.studio.draftClock,null);assert.deepEqual(setup.preview.studio.bluePickLocks,Array(5).fill(null));
 assert.equal(setup.preview.studio.draftObservedAt,0);
});

test('Completed-draft import populates only real form fields and clears confirmation after manual champion/game changes',()=>{
 const data=fromDrafter({draftData:{blueName:'Blue',redName:'Red',bluePick1:'Ahri',redPick1:'Garen'}});
 const elements=Object.fromEntries(['team1','team2','phase','source','room','game',...['blue','red'].flatMap(side=>['Picks','Bans'].flatMap(kind=>Array.from({length:5},(_,i)=>side+kind+i)))].map(key=>[key,{value:''}]));
 elements.room.value='selected-room';elements.game.value='1';
 const form={elements};
 assert.doesNotThrow(()=>writeDraftImport(form,data));
 assert.equal(elements.bluePicks0.value,'Ahri');assert.equal(elements.source.value,'manual');
 const scene={...data,source:'manual',room:'selected-room',game:1};
 assert.equal(readDraftFormLocks(form,scene,null).bluePickLocks[0],true);
 assert.equal(readDraftFormLocks(form,scene,null).draftObservedAt,data.draftObservedAt);
 assert.equal(readDraftFormLocks(form,{...scene,bluePicks:['Garen','','','','']},null).bluePickLocks[0],null);
 assert.deepEqual(readDraftFormLocks(form,{...scene,game:2},null).bluePickLocks,Array(5).fill(null));
 assert.deepEqual(readDraftFormLocks(form,{...scene,room:'other-room'},null).bluePickLocks,Array(5).fill(null));
});
