import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountProducerAuth,validateProducerToken} from '../public/producer-auth.js';
import {mountSetup} from '../public/production-controls.js';

const catalog={leagues:[{id:'one',name:'1. Division'},{id:'two',name:'2. Division'}],configured:true};
const response=(status=200,data=catalog)=>({status,ok:status>=200&&status<300,json:async()=>data});
const submit=form=>form.onsubmit({target:form,preventDefault(){}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function element(value=''){
 return {value,textContent:'',disabled:false,hidden:true,attributes:{},setAttribute(key,value){this.attributes[key]=value;},removeAttribute(key){delete this.attributes[key];}};
}
function auth(fetcher,onAuthenticated=()=>{}){
 const values=new Map([['controlToken','previous-good-token']]),writes=[];
 const storage={getItem:key=>values.get(key),setItem(key,value){writes.push([key,value]);values.set(key,value);}};
 const form=element(),input=element(),button=element(),status=element();button.textContent='Kontrollér og gem nøgle';
 mountProducerAuth({form,input,button,status,storage,fetcher,onAuthenticated});
 return {form,input,button,status,values,writes};
}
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

test('A rejected candidate is checked directly by read-only POST and never replaces an existing valid token',async()=>{
 const calls=[],view=auth(async(path,options)=>{calls.push({path,options});return response(401);},()=>assert.fail('Rejected token must not refresh Setup'));
 view.input.value='  wrong-candidate  ';assert.equal(await submit(view.form),false);
 assert.equal(calls.length,1);assert.equal(calls[0].path,'/api/leagues');assert.equal(calls[0].options.method,'POST');assert.equal(calls[0].options.headers.Authorization,'Bearer wrong-candidate');assert.equal(calls[0].options.body,'{}');
 assert.deepEqual(view.writes,[]);assert.equal(view.values.get('controlToken'),'previous-good-token');assert.match(view.status.textContent,/Forkert producentnøgle/);assert.equal(view.status.hidden,false);assert.equal(view.button.disabled,false);
});

test('Success trims and persists only after acknowledgement, refreshes the catalog once and supports form submission',async()=>{
 let release;const catalogs=[],calls=[];
 const view=auth((path,options)=>{calls.push({path,options});return new Promise(resolve=>{release=resolve;});},result=>catalogs.push(result));
 view.input.value='  correct-candidate  ';const pending=submit(view.form);await submit(view.form);
 assert.equal(calls.length,1);assert.deepEqual(view.writes,[]);assert.equal(view.button.disabled,true);
 release(response());assert.equal(await pending,true);
 assert.deepEqual(view.writes,[['controlToken','correct-candidate']]);assert.equal(view.input.value,'correct-candidate');assert.deepEqual(catalogs,[catalog]);assert.match(view.status.textContent,/godkendt og gemt/);assert.equal(view.form.attributes['aria-busy'],'false');
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/<form id="producer-auth"[^>]*>[\s\S]*?<input id="token"[\s\S]*?<button id="save-token" type="submit">[\s\S]*?id="token-status"[\s\S]*?<\/form>/);
});

test('Network errors and malformed successful responses do not save credentials and permit retry',async()=>{
 let attempts=0;const view=auth(async()=>{if(++attempts===1)throw new TypeError('Failed to fetch');return attempts===2?response(200,{leagues:[null]}):response();});
 view.input.value='candidate';assert.equal(await submit(view.form),false);assert.match(view.status.textContent,/Kunne ikke kontakte serveren/);
 assert.equal(await submit(view.form),false);assert.match(view.status.textContent,/ugyldig divisionsliste/);assert.equal(view.values.get('controlToken'),'previous-good-token');assert.deepEqual(view.writes,[]);
 assert.equal(await submit(view.form),true);assert.equal(view.values.get('controlToken'),'candidate');
 await assert.rejects(validateProducerToken('candidate',{fetcher:async()=>response(403)}),/serverens egen adresse/);
});

test('Typing another candidate while validation is pending invalidates the old success or failure',async()=>{
 for(const ok of [true,false]){
  let release;const view=auth(()=>new Promise(resolve=>{release=resolve;}),()=>assert.fail('Stale validation must not refresh Setup'));
  view.input.value='first';const pending=submit(view.form);view.input.value='second';view.input.oninput();release(response(ok?200:401));
  assert.equal(await pending,false);assert.deepEqual(view.writes,[]);assert.equal(view.input.value,'second');assert.match(view.status.textContent,/Nøglefeltet er ændret/);assert.equal(view.input.attributes['aria-invalid'],undefined);
 }
});

test('Login reloads an initially unauthorized Setup catalog without a state revision or editor replacement',async()=>{
 const state={revision:7},before=structuredClone(state),root=setupRoot();
 const controller=setup(root,async()=>{throw Object.assign(Error('Indtast producentnøglen'),{status:401});},state);await flush();
 assert.match(root.leagueNotice.textContent,/producentnøglen/);const form=root.form,select=root.fields.division;
 const view=auth(async()=>response(),result=>controller.refreshLeagues(result));view.input.value='valid';await submit(view.form);
 assert.equal(root.form,form);assert.equal(root.fields.division,select);assert.equal(root.writes,1);assert.match(select.innerHTML,/1. Division/);assert.equal(root.leagueNotice.textContent,'');assert.deepEqual(state,before);
});

test('A late initial 401 cannot erase the catalog or show an auth error after successful login',async()=>{
 let rejectInitial;const root=setupRoot(),controller=setup(root,()=>new Promise((resolve,reject)=>{rejectInitial=reject;}));
 const view=auth(async()=>response(),result=>controller.refreshLeagues(result));view.input.value='valid';await submit(view.form);
 root.fields.division.value='two';
 rejectInitial(Object.assign(Error('Old unauthenticated request'),{status:401}));await flush();
 assert.equal(root.fields.division.value,'two');assert.match(root.fields.division.innerHTML,/2. Division/);assert.equal(root.leagueNotice.textContent,'');assert.equal(root.writes,1);
 await controller.refreshLeagues(catalog);assert.equal(root.fields.division.value,'two');assert.equal(root.writes,1);
});

test('The initial catalog restores the saved division while later reloads preserve an explicitly empty choice',async()=>{
 const root=setupRoot(),controller=setup(root,async()=>catalog,{revision:7,setup:{leagueId:'two'}});await flush();
 assert.equal(root.fields.division.value,'two');root.fields.division.value='';await controller.refreshLeagues(catalog);assert.equal(root.fields.division.value,'');
});

test('Successful reauthentication preserves step 3 DOM, draft URL, interval, chosen match and manual format',async t=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'FormData');
 Object.defineProperty(globalThis,'FormData',{configurable:true,value:class{constructor(form){this.form=form;}get(key){return this.form.fields[key]?.value??null;}}});
 t.after(()=>Object.defineProperty(globalThis,'FormData',descriptor));
 const league={name:'1. Division',matches:[{id:'m',team1Id:'a',team2Id:'b',format:'',date:'today',time:'19:00'}],teams:[{id:'a',name:'Alpha'},{id:'b',name:'Bravo'}]};
 const root=setupRoot(),controller=setup(root,async path=>path==='/api/leagues'?catalog:league);await flush();
 root.fields.division.value='one';await submit(root.form);
 root.fields.match.value='m';root.fields.match.onchange();root.fields.format.value='BO5';root.fields.format.onchange();await submit(root.form);
 const form=root.form,draft=root.fields.draftUrl,interval=root.fields.interval,writes=root.writes;
 draft.value='https://drafter.lol/draft/unfinished?game=2';draft.selectionStart=10;interval.value='23';
 const view=auth(async()=>response(),result=>controller.refreshLeagues(result));view.input.value='valid';await submit(view.form);
 assert.equal(root.form,form);assert.equal(root.fields.draftUrl,draft);assert.equal(root.fields.interval,interval);assert.equal(root.writes,writes);
 assert.equal(draft.value,'https://drafter.lol/draft/unfinished?game=2');assert.equal(draft.selectionStart,10);assert.equal(interval.value,'23');assert.match(root.html,/BO5 · først til 3 sejre/);
 root.back.listeners.click();assert.equal(root.fields.match.value,'m');assert.equal(root.fields.format.value,'BO5');
});
