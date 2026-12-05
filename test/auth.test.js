import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {hashPassword,verifyPassword,bootstrapAuthUsers,createAuthService} from '../lib/auth.js';
import {createServiceConfig} from '../lib/service-config.js';

const password='unit-test-password-only';
const hashes=await Promise.all([hashPassword(password),hashPassword(password)]);
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'shark-auth-unit-'));let auth;try{bootstrapAuthUsers({dir,users:[{username:'admin',role:'admin',passwordHash:hashes[0]},{username:'producer',role:'producer',passwordHash:hashes[1]}]});await fn(dir,async options=>auth=await createAuthService({dir,...options}));}finally{auth?.close();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep+'shark-auth-unit-'));await rm(dir,{recursive:true,force:true});}}
const req=(headers={},address='127.0.0.1')=>({headers:{host:'localhost:3000',origin:'http://localhost:3000','content-type':'application/json',...headers},socket:{remoteAddress:address}});
const response=()=>({headers:{},setHeader(name,value){this.headers[name.toLowerCase()]=value;}});
async function login(auth,username='producer',headers={}){const res=response(),body=await auth.login(req(headers),res,{username,password});return {body,cookie:res.headers['set-cookie'],request:req({cookie:res.headers['set-cookie'].split(';')[0],'x-csrf-token':body.csrfToken,...headers})};}

test('Passwords use independently salted scrypt hashes and private durable user records',async()=>{
 assert.notEqual(hashes[0],hashes[1]);assert.match(hashes[0],/^scrypt\$32768\$8\$3\$/);
 assert.equal(await verifyPassword(password,hashes[0]),true);assert.equal(await verifyPassword('wrong',hashes[0]),false);
 for(const value of [null,'short','x'.repeat(257)])await assert.rejects(hashPassword(value),/12 og 256/);
 await fixture(async(dir)=>{const raw=await readFile(join(dir,'auth-users.json'),'utf8');assert.ok(!raw.includes(password));assert.throws(()=>bootstrapAuthUsers({dir,users:[]}),/allerede/);if(process.platform!=='win32')assert.equal((await stat(join(dir,'auth-users.json'))).mode&0o777,0o600);});
});

test('Opaque sessions require CSRF plus exact origin and expire/revoke their private streams',()=>fixture(async(dir,create)=>{
 let now=1000;const auth=await create({now:()=>now,sessionTtlMs:1000,controlToken:'private-cli-token'}),logged=await login(auth);
 assert.match(logged.cookie,/HttpOnly/);assert.match(logged.cookie,/SameSite=Strict/);assert.doesNotMatch(logged.cookie,/; Secure/);
 assert.equal(auth.authorize(logged.request,{mutation:true}).user.role,'producer');
 assert.throws(()=>auth.authorize(req({cookie:logged.cookie.split(';')[0]}),{mutation:true}),{status:403});
 assert.throws(()=>auth.authorize({...logged.request,headers:{...logged.request.headers,origin:'https://evil.example'}},{mutation:true}),{status:403});
 assert.throws(()=>auth.authorize({...logged.request,headers:{...logged.request.headers,origin:undefined}},{mutation:true}),{status:403});
 assert.throws(()=>auth.authorize(logged.request,{admin:true}),{status:403});
 const cli=req({authorization:'Bearer private-cli-token',origin:undefined});assert.equal(auth.authorize(cli,{admin:true,mutation:true}).user.role,'admin');
 let closed=0;auth.track(auth.identify(logged.request),()=>closed++);now=2001;assert.equal(auth.identify(logged.request),null);assert.equal(closed,1);
}));

test('Logout and account updates revoke sessions; roles and last-admin protection survive restart',()=>fixture(async(dir,create)=>{
 const auth=await create(),logged=await login(auth);let closed=0;auth.track(auth.identify(logged.request),()=>closed++);
 const out=response();auth.logout(logged.request,out);assert.equal(closed,1);assert.match(out.headers['set-cookie'],/Max-Age=0/);assert.equal(auth.info(logged.request).authenticated,false);
 const again=await login(auth);auth.track(auth.identify(again.request),()=>closed++);
 await auth.upsert({username:'producer',role:'admin'});assert.equal(closed,2);assert.equal(auth.identify(again.request),null);
 auth.remove('admin');assert.throws(()=>auth.remove('producer'),/sidste administrator/);
 await assert.rejects(auth.upsert({username:'producer',role:'producer'}),/sidste administrator/);
 await assert.rejects(auth.upsert({username:'producer',role:'admin',passwordHash:'injected'}),/brugerfelter/);
 auth.close();const reloaded=await create();assert.deepEqual(reloaded.listUsers(),[{username:'producer',role:'admin'}]);
}));

test('Login rate limits repeated failures without trusting forwarded client addresses',()=>fixture(async(dir,create)=>{
 let now=1000;const auth=await create({now:()=>now});
 for(let i=0;i<8;i++)await assert.rejects(auth.login(req({'x-forwarded-for':`10.0.0.${i}`}),response(),{username:'missing',password:'incorrect-password'}),{status:401});
 await assert.rejects(auth.login(req(),response(),{username:'producer',password}),{status:429});
 now+=15*60*1000+1;assert.equal((await login(auth)).body.authenticated,true);
}));

test('Secure cookies and proxy origin are explicit configuration, never inferred from untrusted XFP',()=>fixture(async(dir,create)=>{
 const auth=await create({secureCookie:true,publicOrigin:'https://studio.example'});
 const logged=await login(auth,'producer',{origin:'https://studio.example','x-forwarded-proto':'http'});assert.match(logged.cookie,/; Secure/);
 assert.throws(()=>auth.authorize({...logged.request,headers:{...logged.request.headers,origin:'http://localhost:3000'}},{mutation:true}),{status:403});
}));

test('Runtime secrets persist with explicit overrides and bridge updates reject privileged extra fields',()=>fixture(async(dir)=>{
 let config=createServiceConfig({dir,env:{GOOGLE_SHEETS_API_KEY:'environment-key',BRIDGE_TOKEN:'environment-bridge',DRAFT_WORKER_ENABLED:'false'}});
 config.updateAdmin({googleSheetsApiKey:'runtime-key'});config.updateBridge({workerEnabled:false,rotateKey:true});const rotated=config.get().bridgeToken;
 assert.notEqual(rotated,'environment-bridge');assert.throws(()=>config.updateBridge({workerEnabled:true,googleSheetsApiKey:'override'}),/bridge/);assert.throws(()=>config.updateAdmin({googleSheetsApiKey:'key',users:[]}),/service/);
 config=createServiceConfig({dir,env:{GOOGLE_SHEETS_API_KEY:'old-key',BRIDGE_TOKEN:'old-token'}});assert.equal(config.get().googleSheetsApiKey,'runtime-key');assert.equal(config.get().bridgeToken,rotated);assert.equal(config.get().workerEnabled,false);
 config.updateAdmin({googleSheetsApiKey:''});assert.equal(config.get().googleSheetsApiKey,'');if(process.platform!=='win32')assert.equal((await stat(join(dir,'service-config.json'))).mode&0o777,0o600);
}));
