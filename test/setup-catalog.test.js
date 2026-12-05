import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountSetup} from '../public/production-controls.js';
const catalog={leagues:[{id:'one',name:'1. Division'},{id:'two',name:'2. Division'}],configured:true};
const submit=form=>form.onsubmit({target:form,preventDefault(){}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function element(value=''){return {value,textContent:'',disabled:false,hidden:true,attributes:{},setAttribute(key,value){this.attributes[key]=value;},removeAttribute(key){delete this.attributes[key];}};}
function setupRoot(){
 return {dataset:{},isConnected:true,writes:0,fields:{},form:null,back:null,leagueNotice:element(),formNotice:element(),
  set innerHTML(html){
   this.html=html;this.writes++;this.fields={};this.leagueNotice=element();this.formNotice=element();
   for(const match of html.matchAll(/<select name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){
    const select=element();Object.defineProperty(select,'innerHTML',{get(){return this.optionsHTML;},set(options){this.optionsHTML=options;this.value=/<option value="([^"]*)" selected/.exec(options)?.[1]||'';}});select.innerHTML=match[2];this.fields[match[1]]=select;
   }
   for(const match of html.matchAll(/<input name="([^"]+)"[^>]*value="([^"]*)"[^>]*>/g))this.fields[match[1]]=element(match[2]);
   this.form={fields:this.fields};
   this.back=html.includes('id="setup-back"')?{listeners:{},addEventListener(name,fn){this.listeners[name]=fn;}}:null;
  },
  querySelector(selector){
   if(selector==='form')return this.form;
   if(selector==='#setup-back')return this.back;
   if(selector==='[data-setup-league-error]')return this.leagueNotice;
   if(selector==='[data-setup-form-error]')return this.formNotice;
   const name=/^\[name="([^"]+)"\]$/.exec(selector)?.[1];return name?this.fields[name]||null:null;
  }
 };
}
function setup(root,post,state={revision:7}){return mountSetup({root,state,getState:()=>state,post,onDone(){assert.fail('Login must not submit Setup');},onDirty(){}});}

test('Refreshing a previously unauthorized Setup catalog preserves its revision and editor nodes',async()=>{
 const state={revision:7},before=structuredClone(state),root=setupRoot();
 const controller=setup(root,async()=>{throw Object.assign(Error('Indtast producentnøglen'),{status:401});},state);await flush();
 assert.match(root.leagueNotice.textContent,/producentnøglen/);const form=root.form,select=root.fields.division;
 await controller.refreshLeagues(catalog);
 assert.equal(root.form,form);assert.equal(root.fields.division,select);assert.equal(root.writes,1);assert.match(select.innerHTML,/1. Division/);assert.equal(root.leagueNotice.textContent,'');assert.deepEqual(state,before);
});

test('A late initial 401 cannot erase a newly supplied Setup catalog',async()=>{
 let rejectInitial;const root=setupRoot(),controller=setup(root,()=>new Promise((resolve,reject)=>{rejectInitial=reject;}));
 await controller.refreshLeagues(catalog);
 root.fields.division.value='two';
 rejectInitial(Object.assign(Error('Old unauthenticated request'),{status:401}));await flush();
 assert.equal(root.fields.division.value,'two');assert.match(root.fields.division.innerHTML,/2. Division/);assert.equal(root.leagueNotice.textContent,'');assert.equal(root.writes,1);
 await controller.refreshLeagues(catalog);assert.equal(root.fields.division.value,'two');assert.equal(root.writes,1);
});

test('The initial catalog restores the saved division while later reloads preserve an explicitly empty choice',async()=>{
 const root=setupRoot(),controller=setup(root,async()=>catalog,{revision:7,setup:{leagueId:'two'}});await flush();
 assert.equal(root.fields.division.value,'two');root.fields.division.value='';await controller.refreshLeagues(catalog);assert.equal(root.fields.division.value,'');
});

test('Refreshing Setup metadata preserves step 3 DOM, draft URL, interval, chosen match and manual format',async t=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'FormData');
 Object.defineProperty(globalThis,'FormData',{configurable:true,value:class{constructor(form){this.form=form;}get(key){return this.form.fields[key]?.value??null;}}});
 t.after(()=>Object.defineProperty(globalThis,'FormData',descriptor));
 const league={name:'1. Division',matches:[{id:'m',team1Id:'a',team2Id:'b',format:'',date:'today',time:'19:00'}],teams:[{id:'a',name:'Alpha'},{id:'b',name:'Bravo'}]};
 const root=setupRoot(),controller=setup(root,async path=>path==='/api/leagues'?catalog:league);await flush();
 root.fields.division.value='one';await submit(root.form);
 root.fields.match.value='m';root.fields.match.onchange();root.fields.format.value='BO5';root.fields.format.onchange();await submit(root.form);
 const form=root.form,draft=root.fields.draftUrl,interval=root.fields.interval,writes=root.writes;
 draft.value='https://drafter.lol/draft/unfinished?game=2';draft.selectionStart=10;interval.value='23';
 await controller.refreshLeagues(catalog);
 assert.equal(root.form,form);assert.equal(root.fields.draftUrl,draft);assert.equal(root.fields.interval,interval);assert.equal(root.writes,writes);
 assert.equal(draft.value,'https://drafter.lol/draft/unfinished?game=2');assert.equal(draft.selectionStart,10);assert.equal(interval.value,'23');assert.match(root.html,/BO5 · først til 3 sejre/);
 root.back.listeners.click();assert.equal(root.fields.match.value,'m');assert.equal(root.fields.format.value,'BO5');
});
