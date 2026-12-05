import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatCountdown,parseCountdownInput,countdownView,mountCountdownControls} from '../public/countdown-controls.js';

const fixture=(countdown={duration:600,remaining:600,endAt:null},extra={})=>({revision:1,countdown,...extra});
const submit=form=>form.onsubmit({preventDefault(){}});
function mockRoot(){
 const root={writes:0,attributes:{},elements:{},ownerDocument:{activeElement:null},setAttribute(name,value){this.attributes[name]=value;}};
 const element=(dataset={})=>({dataset,value:'',textContent:'',disabled:false,attributes:{},classList:{toggle(){}},setAttribute(name,value){this.attributes[name]=value;},removeAttribute(name){delete this.attributes[name];},focus(){root.ownerDocument.activeElement=this;}});
 for(const name of ['form','input','apply','value','status','baseline','feedback'])root.elements[name]=element();
 root.buttons=['start','pause','reset'].map(countdownCommand=>element({countdownCommand}));
 Object.defineProperty(root,'innerHTML',{set(value){this.writes++;this.html=value;}});
 root.querySelector=selector=>root.elements[selector.slice('[data-countdown-'.length,-1)];
 root.querySelectorAll=selector=>{assert.equal(selector,'[data-countdown-command]');return root.buttons;};
 return root;
}
function mount(options={}){
 const root=mockRoot(),calls=[];
 const panel=mountCountdownControls({root,onCommand:async payload=>{calls.push(payload);return true;},...options});
 panel.update(fixture());panel.setAvailability({connected:true});
 return {root,panel,calls,...root.elements,start:root.buttons[0],pause:root.buttons[1],reset:root.buttons[2]};
}

test('Countdown input accepts minutes:seconds from zero through 24 hours and rejects ambiguous or invalid values',()=>{
 for(const [text,seconds] of [['00:00',0],['0:05',5],[' 05:09 ',309],['60:00',3600],['1440:00',86400]])assert.equal(parseCountdownInput(text),seconds);
 for(const value of ['',null,'60','-1:00','1:5','10:60','1.5:00','1440:01','9999:59','<b>5:00</b>'])assert.throws(()=>parseCountdownInput(value));
 assert.equal(formatCountdown(0),'00:00');assert.equal(formatCountdown(86400),'1440:00');assert.equal(formatCountdown(59.1),'01:00');
});

test('View reads the canonical global countdown regardless of selected graphics and supports migrated legacy data',()=>{
 const state=fixture({duration:120,remaining:120,endAt:61000},{blackout:{pause:true},preview:{pause:{duration:999}},program:{pause:{duration:999,timer:{remaining:999,endAt:null}}}});
 assert.deepEqual(countdownView(state,11000),{duration:120,remaining:50,running:true,status:'Kører'});
 assert.equal(countdownView(state,62000).status,'Udløbet');assert.equal(countdownView(state,62000).remaining,0);
 assert.deepEqual(countdownView({program:{pause:{duration:300,timer:{remaining:40,endAt:null}}}},0),{duration:300,remaining:40,running:false,status:'Sat på pause'});
 assert.equal(countdownView(null,0),null);
});

test('Live display uses server clock offset and retains it when an action response omits serverTime',()=>{
 let now=1000;const {panel,value}=mount({now:()=>now});
 const state=fixture({duration:60,remaining:60,endAt:41000},{serverTime:11000});
 panel.update(state);assert.equal(value.textContent,'00:30');
 now=6000;panel.tick();assert.equal(value.textContent,'00:25');
 const response={...state,revision:2};delete response.serverTime;
 panel.update(response);assert.equal(value.textContent,'00:25');
 now=40000;panel.tick();assert.equal(value.textContent,'00:00');
});

test('SSE, revision changes and connection state never recreate or overwrite a focused time input',()=>{
 const {root,panel,input,baseline}=mount();
 assert.equal(input.value,'10:00');input.value='12:34';input.oninput();input.focus();input.selectionStart=2;input.selectionEnd=4;
 panel.update(fixture({duration:90,remaining:45,endAt:null},{revision:2}));
 panel.setAvailability({connected:false,busy:true});panel.tick();
 assert.equal(root.writes,1);assert.equal(root.ownerDocument.activeElement,input);
 assert.equal(input.value,'12:34');assert.equal(input.selectionStart,2);assert.equal(input.selectionEnd,4);assert.equal(input.disabled,false);
 assert.match(baseline.textContent,/01:30/);
});

test('Apply waits for acknowledgement, ignores double submit and preserves newer typing during the request',async()=>{
 let release;const calls=[];
 const {panel,root,input,form,apply,feedback}=mount({onCommand:payload=>{calls.push(payload);return new Promise(resolve=>{release=resolve;});}});
 input.value='2:30';input.oninput();const pending=submit(form);submit(form);
 assert.deepEqual(calls,[{command:'set',seconds:150}]);assert.equal(apply.disabled,true);assert.equal(root.attributes['aria-busy'],'true');assert.equal(feedback.textContent,'');
 input.value='09:09';input.oninput();panel.update(fixture({duration:150,remaining:150,endAt:null},{revision:2}));
 release(true);await pending;
 assert.equal(input.value,'09:09');assert.match(feedback.textContent,/nye indtastning er ikke anvendt/);assert.equal(apply.disabled,false);assert.equal(root.attributes['aria-busy'],'false');
});

test('Start, pause and reset send only their explicit commands; applying zero is valid and does not start the timer',async()=>{
 const {panel,calls,input,form,start,pause,reset}=mount();
 assert.equal(start.disabled,false);assert.equal(pause.disabled,true);
 await start.onclick();panel.update(fixture({duration:600,remaining:600,endAt:Date.now()+600000}));
 assert.equal(start.disabled,true);assert.equal(pause.disabled,false);
 await pause.onclick();await reset.onclick();
 input.value='0:00';input.oninput();await submit(form);
 assert.deepEqual(calls,[{command:'start'},{command:'pause'},{command:'reset'},{command:'set',seconds:0}]);assert.equal(input.value,'00:00');
 panel.update(fixture({duration:0,remaining:0,endAt:null}));assert.equal(start.disabled,true);
});

test('Invalid values, offline state and other in-flight actions do not send a timer command',async()=>{
 const {panel,root,calls,input,form,start,feedback}=mount();
 input.value='1440:01';await submit(form);assert.equal(calls.length,0);assert.equal(input.attributes['aria-invalid'],'true');assert.equal(root.ownerDocument.activeElement,input);assert.match(feedback.textContent,/24 timer/);
 input.value='05:00';input.oninput();assert.equal(input.attributes['aria-invalid'],undefined);
 panel.setAvailability({connected:false});await submit(form);assert.equal(calls.length,0);assert.match(feedback.textContent,/Ingen serverforbindelse/);
 panel.setAvailability({connected:true,busy:true});await submit(form);await start.onclick();assert.equal(calls.length,0);
});

test('Network or server rejection leaves the time and typed input intact, then permits retry',async()=>{
 let attempt=0;
 const {input,form,value,apply,feedback}=mount({onCommand:async()=>{attempt++;if(attempt===1)throw new TypeError('Failed to fetch');if(attempt===2)throw Error('En anden producent har ændret produktionen. Prøv igen.');return true;}});
 input.value='3:00';input.oninput();await submit(form);
 assert.match(feedback.textContent,/Kunne ikke kontakte serveren/);assert.match(feedback.textContent,/ikke bekræftet/);assert.equal(input.value,'3:00');assert.equal(value.textContent,'10:00');assert.equal(apply.disabled,false);
 await submit(form);assert.match(feedback.textContent,/anden producent/);assert.equal(input.value,'3:00');
 await submit(form);assert.equal(attempt,3);assert.equal(input.value,'03:00');assert.equal(feedback.textContent,'Tiden er anvendt.');
});

test('The global countdown mount is outside the replaceable editor and legacy timer controls are gone',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const control=readFileSync(new URL('../public/control.js',import.meta.url),'utf8');
 const rundown=readFileSync(new URL('../public/production-controls.js',import.meta.url),'utf8');
 assert.match(html,/<section id="global-countdown"[^>]*><\/section>[\s\S]*<section id="editor"><\/section>/);
 assert.doesNotMatch(control+rundown,/timer-strip|timer-display|data-timer|data-clock|input\('duration'/);
 assert.match(control,/channel:channel==='setup'\?'pause':channel/);
 assert.match(control,/check\('showTimer'/);
});
