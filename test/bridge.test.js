import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const context=vm.createContext({URL,module:{exports:{}}});vm.runInContext(readFileSync(new URL('../extension/extract.js',import.meta.url),'utf8'),context);
const {extractDraft}=context.module.exports;
function fixture(missing=false){const map=new Map();const node=(label,text=label)=>({getClientRects:()=>[1],getAttribute:k=>k==='aria-label'?label:null,textContent:text,querySelector:()=>null});map.set('#blue-team-name',[node('Blue')]);map.set('#red-team-name',[node('Red')]);map.set('#step-name',[node('Waiting for drafters')]);for(const side of ['blue','red'])for(const kind of ['pick','ban'])for(let i=1;i<=5;i++){if(missing&&side==='red'&&kind==='pick'&&i===5)continue;map.set(`[data-testid="mobile-${side}-${kind}-${i}"]`,[node(side==='blue'&&kind==='ban'&&i===4?'Ahri':'Empty slot')]);}return{querySelectorAll:s=>map.get(s)||[]};}
test('visible DOM bridge reads numbered mobile slots, not visual row order',()=>{const p=extractDraft(fixture(),'https://drafter.lol/draft/X3MGLG_S?game=1');assert.equal(p.room,'X3MGLG_S');assert.equal(p.data.blueBans[3],'Ahri');assert.equal(p.data.blueBans[0],'');assert.equal(p.data.redPicks.length,5);});
test('missing layout fails closed instead of erasing the broadcast',()=>assert.equal(extractDraft(fixture(true),'https://drafter.lol/draft/X3MGLG_S?game=1'),null));
test('desktop active draft reads pick text, SVG empty slots and numeric ban image IDs',()=>{
 vm.runInContext(readFileSync(new URL('../extension/champions.js',import.meta.url),'utf8'),context);
 const map=new Map(),node=(text,img)=>({textContent:text,getClientRects:()=>[1],getAttribute:()=>null,querySelector:selector=>selector==='img'&&img?{getAttribute:k=>k==='src'?img:k==='alt'?'Ban':null}:null});
 map.set('#blue-team-name',[node('Team 1')]);map.set('#red-team-name',[node('Team 2')]);
 for(const side of ['blue','red'])for(const kind of ['pick','ban'])for(let i=1;i<=5;i++)map.set(`#${side}-${kind}-${i}`,[node(kind==='pick'&&i===1?'Aatrox':i===1?'':'Empty slotNone',kind==='ban'&&i===1?'/game-sized/champions/893-128.webp':null)]);
 const p=extractDraft({querySelectorAll:s=>map.get(s)||[]},'https://drafter.lol/draft/X3MGLG_S?game=1');assert.equal(p.data.bluePicks[0],'Aatrox');assert.equal(p.data.blueBans[0],'Aurora');assert.equal(p.data.redBans[4],'');
 map.set('#red-ban-5',[node('','/game-sized/champions/999999-128.webp')]);assert.equal(extractDraft({querySelectorAll:s=>map.get(s)||[]},'https://drafter.lol/draft/X3MGLG_S?game=1'),null);
});

function timedFixture({side='blue',action='pick',slot=0,seconds='27',locked=false,focused=true,hiddenTimer=false,secondActive=false,mobile=false}={}){
 const map=new Map(),visible={getClientRects:()=>[1]},node=(text,children={})=>({...visible,textContent:text,getAttribute:()=>null,querySelector:selector=>children[selector]||null});
 map.set('#blue-team-name',[node('Blue')]);map.set('#red-team-name',[node('Red')]);
 // Localized/free-form phase text must never select the side or action.
 map.set('#step-name',[node('Unrelated localized phase')]);
 map.set('#timer',[{...node(seconds),getClientRects:()=>hiddenTimer?[]:[1]}]);
 for(const team of ['blue','red'])for(const kind of ['pick','ban'])for(let i=0;i<5;i++){
  const active=focused&&team===side&&kind===action&&i===slot||secondActive&&team==='red'&&kind==='ban'&&i===4;
  const champion=kind==='pick'&&i===0?'Ahri':'';
  const children={};
  if(active)children[`.pulse-animation-${team}, .stream-active-slot-pulse`]=visible;
  if(locked&&champion&&!mobile)children['img.pick-lock-image']=visible;
  const item=node(champion||'Empty slotNone',children);
  item.getAttribute=key=>key==='aria-label'?champion||'Empty slot':null;
  map.set(mobile?`[data-testid="mobile-${team}-${kind}-${i+1}"]`:`#${team}-${kind}-${i+1}`,[item]);
 }
 return {querySelectorAll:selector=>map.get(selector)||[]};
}

test('Draft timer uses visible seconds and exactly one marked slot, including bans and zero seconds',()=>{
 for(const [side,action,slot,seconds]of [['blue','pick',0,'27'],['red','ban',4,'0'],['blue','ban',1,'600']]){
  const data=extractDraft(timedFixture({side,action,slot,seconds}),'https://drafter.lol/draft/example?game=2').data;
  assert.deepEqual(JSON.parse(JSON.stringify(data.draftClock)),{side,action,slot,remaining:Number(seconds)});
 }
 for(const options of [{seconds:''},{seconds:'—'},{seconds:'27.5'},{seconds:'30 sec'},{seconds:'601'},{seconds:'-1'},
  {hiddenTimer:true},{focused:false},{secondActive:true}]){
  assert.equal(extractDraft(timedFixture(options),'https://drafter.lol/draft/example').data.draftClock,null);
 }
});

test('Pick confirmations require a visible lock image; hover, empty and unmarked mobile slots are not locked',()=>{
 const read=options=>extractDraft(timedFixture(options),'https://drafter.lol/draft/example').data;
 assert.equal(read({locked:true}).bluePickLocks[0],false,'Active hover takes precedence over an old lock class');
 assert.equal(read({locked:true,focused:false}).bluePickLocks[0],true);
 assert.equal(read({locked:false,focused:false}).bluePickLocks[0],null);
 assert.equal(read({locked:true,focused:false,mobile:true}).bluePickLocks[0],null);
 assert.equal(read({locked:true,focused:false}).bluePickLocks[1],false,'An empty slot cannot be confirmed');
});
