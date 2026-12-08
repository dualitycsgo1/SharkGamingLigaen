import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDraftLockTracker,createDraftLockMotion,createDraftObservationGate,patchDraftChildren,draftLockDuration} from '../public/draft-motion.js';
import {studioGraphic,draftClockGraphic} from '../public/broadcast-output.js';
const pick=(champion='',locked=null,key='blue:0')=>({key,champion,locked});

test('Initial or reconnect snapshots establish a baseline without replaying completed locks',()=>{
 const tracker=createDraftLockTracker();
 assert.deepEqual(tracker.update([pick('Ahri',true)]),[]);assert.deepEqual(tracker.update([pick('Ahri',true)]),[]);
 tracker.reset();assert.deepEqual(tracker.update([pick('Garen',true)]),[]);
 assert.deepEqual(tracker.update([pick('Garen',true)],{scope:'new-game'}),[]);
});
test('First bridge snapshot and bridge gaps rebaseline even while the output SSE remains connected',()=>{
 const gate=createDraftObservationGate(),tracker=createDraftLockTracker();
 const update=(slots,observedAt,now,connected=true)=>{const observation=gate.update({observedAt,now,connected});if(observation.baseline)tracker.reset();return tracker.update(slots,{active:observation.active});};
 // Setup is visible before a bridge has ever observed it.
 assert.deepEqual(update([pick()],undefined,1000),[]);
 assert.deepEqual(update([pick('Ahri',true)],1000,1000),[]);
 assert.deepEqual(update([pick('Garen',false)],1200,1200),[]);
 assert.deepEqual(update([pick('Garen',true)],1300,1300),['blue:0']);
 // First snapshot after a long bridge gap, without an intervening stale render.
 assert.deepEqual(update([pick('Mel',true)],9000,9000),[]);
 assert.deepEqual(update([pick('Viego',false)],9100,9100),[]);
 assert.deepEqual(update([pick('Viego',true)],9200,9200),['blue:0']);
 // An SSE heartbeat cannot freshen old upstream data.
 assert.deepEqual(update([pick('Viego',true)],9200,15000),[]);
 assert.deepEqual(update([pick('Qiyana',true)],15000,15000),[]);
 assert.deepEqual(update([pick('Qiyana',true)],15000,15001,false),[]);
 assert.deepEqual(update([pick('Amumu',true)],15100,15100,true),[]);
});
test('Observation gate accepts the age boundary and fails closed on malformed or future timestamps',()=>{
 const gate=createDraftObservationGate();
 for(const observedAt of [undefined,null,0,'1000',NaN,Infinity,7001])assert.deepEqual(gate.update({observedAt,now:7000}),{active:false,baseline:false});
 assert.deepEqual(gate.update({observedAt:2000,now:7000}),{active:true,baseline:true});
 assert.deepEqual(gate.update({observedAt:2000,now:7001}),{active:false,baseline:false});
 assert.deepEqual(gate.update({observedAt:7001,now:7001}),{active:true,baseline:true});
 gate.reset();assert.deepEqual(gate.update({observedAt:7001,now:7001}),{active:true,baseline:true});
});
test('Only explicit hover-to-lock or a newly confirmed champion triggers once',()=>{
 const tracker=createDraftLockTracker();tracker.update([pick('Ahri',false)]);
 assert.deepEqual(tracker.update([pick('Ahri',true)]),['blue:0']);
 for(let i=0;i<20;i++)assert.deepEqual(tracker.update([pick('Ahri',true)]),[]);
 tracker.update([pick('Garen',false)]);assert.deepEqual(tracker.update([pick('Garen',true)]),['blue:0']);
});
test('Hover changes and legacy unknown lock flags do not invent a lock',()=>{
 const tracker=createDraftLockTracker();tracker.update([pick()]);
 for(const [name,flag]of [['Ahri',false],['Garen',false],['Garen',null],['Garen','true'],['Garen',1]])assert.deepEqual(tracker.update([pick(name,flag)]),[]);
 // Late confirmation of an already visible, unknown snapshot is a baseline.
 assert.deepEqual(tracker.update([pick('Garen',true)]),[]);
 assert.deepEqual(tracker.update([pick('Mel',true)]),['blue:0']);
});
test('Empty-to-confirmed picks work, while known champions traded between slots do not replay',()=>{
 const tracker=createDraftLockTracker();tracker.update([pick(),pick('',null,'blue:1')]);
 assert.deepEqual(tracker.update([pick('Ahri',true),pick('Garen',true,'blue:1')]),['blue:0','blue:1']);
 assert.deepEqual(tracker.update([pick('Garen',true),pick('Ahri',true,'blue:1')]),[]);
 tracker.update([pick('Garen',false),pick('Ahri',false,'blue:1')]);
 assert.deepEqual(tracker.update([pick('Garen',true),pick('Ahri',true,'blue:1')]),[]);
});
test('Hide/show, malformed frames, duplicate keys and game changes establish safe new baselines',()=>{
 const tracker=createDraftLockTracker();tracker.update([pick('',false)]);
 tracker.update([pick('Ahri',true)],{active:false});assert.deepEqual(tracker.update([pick('Ahri',true)]),[]);
 tracker.update(null);assert.deepEqual(tracker.update([pick('Garen',true)]),[]);
 tracker.update([pick('Mel',false),pick('Ahri',false)]);assert.deepEqual(tracker.update([pick('Mel',true)]),[]);
 assert.deepEqual(tracker.update([pick('Viego',true)],{scope:'game2'}),[]);
 tracker.update([pick()],{scope:'game2'});assert.deepEqual(tracker.update([pick('Viego',true)],{scope:'game2'}),['blue:0']);
});

function animatedSlot(){
 const attributes={'data-draft-slot':'blue:0','data-draft-champion':'Ahri','data-draft-locked':'false'},calls=[],animations=[];
 const targets=Object.fromEntries(['[data-draft-portrait]','.draft-lock-sweep','.draft-lock-accent'].map(selector=>[selector,{animate(frames,options){
  calls.push({selector,frames,options});let finish;const animation={finished:new Promise(resolve=>{finish=resolve;}),cancelled:false,cancel(){this.cancelled=true;finish();}};animations.push(animation);return animation;
 }}]));
 return {attributes,calls,animations,getAttribute:name=>attributes[name]??null,querySelector:selector=>targets[selector]};
}
test('A confirmed lock animates only its three stable targets for 720 ms and resets cleanly',()=>{
 const slot=animatedSlot(),motion=createDraftLockMotion({querySelectorAll:()=>[slot]},{reducedMotion:()=>false});
 motion.update();assert.equal(slot.calls.length,0);slot.attributes['data-draft-locked']='true';
 assert.deepEqual(motion.update(),['blue:0']);assert.equal(slot.calls.length,3);assert.ok(slot.calls.every(call=>call.options.duration===draftLockDuration));
 motion.update();assert.equal(slot.calls.length,3);motion.reset();assert.ok(slot.animations.every(animation=>animation.cancelled));
 motion.update();assert.equal(slot.calls.length,3);
});
test('Reduced motion consumes new locks without animating or replaying them later',()=>{
 const slot=animatedSlot();let reduced=true;const motion=createDraftLockMotion({querySelectorAll:()=>[slot]},{reducedMotion:()=>reduced});
 motion.update();slot.attributes['data-draft-locked']='true';assert.deepEqual(motion.update(),['blue:0']);assert.equal(slot.calls.length,0);
 reduced=false;motion.update();assert.equal(slot.calls.length,0);
});
test('A replacement hover cancels the previous champion accent without animating the new hover',()=>{
 const slot=animatedSlot(),motion=createDraftLockMotion({querySelectorAll:()=>[slot]},{reducedMotion:()=>false});
 motion.update();slot.attributes['data-draft-locked']='true';motion.update();assert.equal(slot.calls.length,3);
 slot.attributes['data-draft-champion']='Garen';slot.attributes['data-draft-locked']='false';
 assert.deepEqual(motion.update(),[]);assert.ok(slot.animations.every(animation=>animation.cancelled));assert.equal(slot.calls.length,3);
});
test('Changing game scope cancels all in-flight effects even when the same locked portrait survives',()=>{
 const slot=animatedSlot(),motion=createDraftLockMotion({querySelectorAll:()=>[slot]},{reducedMotion:()=>false});
 motion.update({scope:'game1'});slot.attributes['data-draft-locked']='true';motion.update({scope:'game1'});
 assert.equal(slot.calls.length,3);assert.ok(slot.animations.every(animation=>!animation.cancelled));
 assert.deepEqual(motion.update({scope:'game2'}),[]);assert.ok(slot.animations.every(animation=>animation.cancelled));assert.equal(slot.calls.length,3);
 motion.update({scope:'game2'});assert.equal(slot.calls.length,3);
 slot.attributes['data-draft-champion']='Garen';slot.attributes['data-draft-locked']='false';motion.update({scope:'game2'});
 slot.attributes['data-draft-locked']='true';assert.deepEqual(motion.update({scope:'game2'}),['blue:0']);assert.equal(slot.calls.length,6);
});

// Small DOM double for node identity regression; browser fixture covers native DOM.
class Element{
 constructor(tag,attributes={},children=[]){this.localName=tag;this.nodeName=tag.toUpperCase();this.nodeType=1;this.namespaceURI='html';this.attrs={...attributes};this.childNodes=[];for(const child of children)this.insertBefore(child,null);}
 get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));}
 get firstChild(){return this.childNodes[0]||null;}
 get nextSibling(){return this.parent?.childNodes[this.parent.childNodes.indexOf(this)+1]||null;}
 getAttribute(name){return this.attrs[name]??null;}hasAttribute(name){return Object.hasOwn(this.attrs,name);}
 setAttribute(name,value){this.attrs[name]=value;}removeAttribute(name){delete this.attrs[name];}
 insertBefore(node,cursor){node.remove();const index=cursor?this.childNodes.indexOf(cursor):this.childNodes.length;this.childNodes.splice(index,0,node);node.parent=this;}
 remove(){if(this.parent){this.parent.childNodes.splice(this.parent.childNodes.indexOf(this),1);this.parent=null;}}
 cloneNode(deep){return new Element(this.localName,this.attrs,deep?this.childNodes.map(child=>child.cloneNode(true)):[]);}
}
const image=src=>new Element('img',{'data-key':'portrait',src});
test('Live phase/timer/lock updates retain the exact decoded portrait and overlay nodes',()=>{
 const portrait=image('/champions/Ahri/portrait'),sweep=new Element('i',{'data-key':'sweep'}),slot=new Element('div',{'data-key':'blue:0','data-draft-locked':'false'},[portrait,sweep]);
 const root=new Element('main',{},[slot]);
 const next=new Element('main',{},[new Element('div',{'data-key':'blue:0','data-draft-locked':'true'},[new Element('span',{'data-key':'new-label'}),image('/champions/Ahri/portrait'),new Element('i',{'data-key':'sweep'})])]);
 patchDraftChildren(root,next);assert.equal(root.firstChild,slot);assert.equal(slot.childNodes[1],portrait);assert.equal(slot.childNodes[2],sweep);assert.equal(slot.getAttribute('data-draft-locked'),'true');
 patchDraftChildren(root,next);assert.equal(slot.childNodes[1],portrait);assert.equal(slot.childNodes[2],sweep);
 const changed=new Element('main',{},[new Element('div',{'data-key':'blue:0'},[image('/champions/Garen/portrait'),new Element('i',{'data-key':'sweep'})])]);
 patchDraftChildren(root,changed);assert.equal(root.firstChild,slot);assert.notEqual(slot.firstChild,portrait);assert.equal(slot.firstChild.getAttribute('src'),'/champions/Garen/portrait');assert.equal(slot.childNodes[1],sweep);
});

const studio=()=>({production:{},league:{name:'1. Division',team1:{id:'b',name:'Blue'},team2:{id:'r',name:'Red'}},graphic:'draft',game:1,phase:'Pick & Ban',team1:'Blue',team2:'Red',score1:0,score2:0,bluePicks:['Ahri','','','',''],redPicks:['Garen','','','',''],blueBans:Array(5).fill(''),redBans:Array(5).fill('')});
test('Studio markup distinguishes confirmed picks, active hovers and unknown legacy values',()=>{
 const state=studio();state.bluePickLocks=[false,null,null,null,null];state.redPickLocks=[true,null,null,null,null];
 const html=studioGraphic(state,1000);
 assert.match(html,/data-draft-slot="blue:0" data-draft-champion="Ahri" data-draft-locked="false"/);
 assert.match(html,/data-draft-slot="red:0" data-draft-champion="Garen" data-draft-locked="true"/);
 assert.equal((html.match(/data-draft-portrait/g)||[]).length,2);
 assert.equal((html.match(/class="draft-slot locked"/g)||[]).length,1);
 const legacy=studioGraphic(studio(),1000);assert.doesNotMatch(legacy,/class="draft-slot locked"/);assert.equal((legacy.match(/data-draft-locked="unknown"/g)||[]).length,10);
});
test('Studio shows the observed timer only at its active team and removes stale or invalid clocks',()=>{
 const state=studio();state.draftClock={side:'red',action:'ban',slot:1,remaining:27,receivedAt:1000};
 const html=studioGraphic(state,2000),blue=html.indexOf('data-key="draft-side-blue"'),red=html.indexOf('data-key="draft-side-red"'),timer=html.indexOf('data-key="draft-clock"');
 assert.ok(blue<red&&red<timer);assert.equal((html.match(/data-key="draft-clock"/g)||[]).length,1);assert.match(html,/<span>BAN<\/span><strong>27<\/strong>/);
 assert.equal(draftClockGraphic(state.draftClock,'red',6000).includes('27'),true);
 assert.equal(draftClockGraphic(state.draftClock,'red',6001),'');
 assert.equal(draftClockGraphic({...state.draftClock,remaining:'27'},'red',2000),'');
 assert.equal(draftClockGraphic({...state.draftClock,side:'other'},'red',2000),'');
});
test('Champion and phase data remain escaped in draft identity attributes and labels',()=>{
 const state=studio();state.bluePicks[0]='"><img src=x onerror=alert(1)>';state.phase='<script>bad</script>';state.game='<bad>';state.bluePickLocks=[true,null,null,null,null];
 const html=studioGraphic(state,1000);assert.doesNotMatch(html,/<script>|<bad>|<img src=x/);assert.match(html,/data-draft-champion="&quot;&gt;&lt;img/);assert.match(html,/GAME &lt;bad&gt;/);
});
