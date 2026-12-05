import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {hashPassword,bootstrapAuthUsers} from '../lib/auth.js';

const password='http-test-password-only',token='test-cli-token-never-production',bridge='test-original-bridge';
const hashes=await Promise.all([hashPassword(password),hashPassword(password)]);
async function start(dir){const child=spawn(process.execPath,['server.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,DRAFT_WORKER_ENABLED:'false',PORT:'0',HOST:'127.0.0.1',DATA_DIR:dir,CONTROL_TOKEN:token,BRIDGE_TOKEN:bridge,AUTH_SECURE_COOKIE:'false',AUTH_PUBLIC_ORIGIN:'',GOOGLE_SHEETS_API_KEY:''},stdio:['ignore','pipe','pipe']});const origin=await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('Server timeout')),5000);child.stdout.on('data',data=>{text+=data;const match=text.match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0]);}});child.on('exit',code=>{clearTimeout(timer);reject(Error('Server exit '+code));});child.stderr.on('data',data=>{clearTimeout(timer);reject(Error(String(data)));});});return{child,origin};}
const stop=child=>new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');});
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'shark-auth-http-'));let server;try{bootstrapAuthUsers({dir,users:[{username:'admin',role:'admin',passwordHash:hashes[0]},{username:'producer',role:'producer',passwordHash:hashes[1]}]});server=await start(dir);await run({dir,...server});}finally{if(server?.child.exitCode===null)await stop(server.child);assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep+'shark-auth-http-'));await rm(dir,{recursive:true,force:true});}}
async function login(origin,username){const res=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})});assert.equal(res.status,200);const body=await res.json();return {cookie:res.headers.get('set-cookie').split(';')[0],csrf:body.csrfToken,body};}
function client(origin,session){return(path,{method='GET',body,headers={},...options}={})=>fetch(origin+path,{method,headers:{Cookie:session.cookie,Origin:origin,'X-CSRF-Token':session.csrf,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body),...options});}
async function firstEvent(response){const reader=response.body.getReader(),decoder=new TextDecoder();let text='';while(!text.includes('\n\n')){const {value}=await reader.read();text+=decoder.decode(value);}return {reader,text};}

test('Controller pages and APIs require login, while program assets/output and LHM metadata remain public',()=>fixture(async({origin})=>{
 for(const path of ['/','/index.html','/%69ndex.html','/INDEX.HTML','/%2findex.html','/lhm.html','/output/pause?bus=preview','/output.html?bus=preview']){
  const res=await fetch(origin+path,{redirect:'manual'});assert.equal(res.status,302,path);assert.match(res.headers.get('location'),/^\/login\?next=/);
 }
 for(const path of ['/index.html.','/index.html%20','/index.html::$DATA'])assert.equal((await fetch(origin+path,{redirect:'manual'})).status,400,path);
 for(const path of ['/api/state','/api/events','/api/settings','/api/output/state?channel=pause&bus=preview','/api/output/events?channel=studio&bus=preview'])assert.equal((await fetch(origin+path)).status,401,path);
 for(const path of ['/output/pause','/output/studio','/assets/01-Starting-Soon.png','/api/lol/state'])assert.equal((await fetch(origin+path)).status,200,path);
 assert.deepEqual(await(await fetch(origin+'/api/auth/session')).json(),{authenticated:false,user:null});
 const out=await(await fetch(origin+'/api/output/state?channel=pause')).json();assert.deepEqual(Object.keys(out.program),['pause']);assert.equal(out.setup,undefined);assert.equal(out.preview,undefined);assert.equal(out.bridge,undefined);assert.equal(out.worker,undefined);
 assert.equal((await fetch(origin+'/api/output/state?channel=unknown')).status,400);
 const publicEvents=await fetch(origin+'/api/output/events?channel=pause',{signal:AbortSignal.timeout(3000)}),event=await firstEvent(publicEvents);assert.match(event.text,/"program"/);assert.doesNotMatch(event.text,/"setup"|"bridge"/);await event.reader.cancel();
 assert.equal((await fetch(origin+'/api/state',{headers:{Authorization:`Bearer ${token}`}})).status,200);
}));

test('Producer and admin permissions, CSRF, secret redaction, bridge rotation and user revocation are enforced on the server',()=>fixture(async({origin,dir})=>{
 const producer=await login(origin,'producer'),admin=await login(origin,'admin'),p=client(origin,producer),a=client(origin,admin);
 assert.equal((await p('/')).status,200);assert.equal((await p('/api/state')).status,200);
 assert.deepEqual(Object.keys(await(await p('/api/settings')).json()),['bridge']);
 assert.equal((await p('/api/settings',{method:'POST',body:{googleSheetsApiKey:'must-not-write'}})).status,403);
 assert.equal((await p('/api/auth/users',{method:'POST',body:{username:'attacker',role:'admin',password}})).status,403);
 assert.equal((await p('/api/auth/users/admin',{method:'DELETE'})).status,403);
 assert.equal((await p('/api/settings/bridge',{method:'POST',body:{workerEnabled:false,googleSheetsApiKey:'smuggled'}})).status,400);
 assert.equal((await p('/api/settings/bridge',{method:'POST',body:{workerEnabled:false},headers:{'X-CSRF-Token':''}})).status,403);
 assert.equal((await p('/api/settings/bridge',{method:'POST',body:{workerEnabled:false},headers:{Origin:'https://evil.example'}})).status,403);
 assert.equal((await p('/api/settings/bridge',{method:'POST',body:{workerEnabled:false,rotateKey:true}})).status,200);
 const key=(await(await p('/api/bridge-key',{method:'POST',body:{}})).json()).key;assert.notEqual(key,bridge);
 assert.equal((await fetch(origin+'/api/bridge-config',{headers:{Authorization:`Bearer ${bridge}`}})).status,401);
 assert.equal((await fetch(origin+'/api/bridge-config',{headers:{Authorization:`Bearer ${key}`}})).status,200);
 assert.equal((await a('/api/settings',{method:'POST',body:{googleSheetsApiKey:'private-runtime-sheets-key'}})).status,200);
 const settings=await(await a('/api/settings')).json();assert.equal(settings.googleSheetsKeyConfigured,true);assert.equal(settings.users.length,2);assert.doesNotMatch(JSON.stringify(settings),/private-runtime|scrypt\$|passwordHash/);
 const control=await firstEvent(await p('/api/events',{signal:AbortSignal.timeout(5000)}));
 const preview=await firstEvent(await p('/api/output/events?channel=pause&bus=preview',{signal:AbortSignal.timeout(5000)}));
 assert.equal((await a('/api/auth/users',{method:'POST',body:{username:'producer',role:'producer',password:'changed-password-only'}})).status,200);
 for(const stream of [control,preview]){let text='';while(true){const {value,done}=await stream.reader.read();if(done)break;text+=new TextDecoder().decode(value);}assert.match(text,/auth-expired/);}
 assert.equal((await p('/api/state')).status,401);assert.equal((await(await p('/api/auth/session')).json()).authenticated,false);
 assert.equal((await a('/api/auth/users/admin',{method:'DELETE'})).status,400);
 const raw=await readFile(join(dir,'auth-users.json'),'utf8');assert.doesNotMatch(raw,/changed-password-only|http-test-password-only/);
 assert.equal((await a('/api/auth/logout',{method:'POST',body:{}})).status,200);assert.equal((await a('/api/state')).status,401);
}));

test('Login rejects cross-site/missing origins, applies rate limits and uses no default account',()=>fixture(async({origin})=>{
 const post=(body,headers={})=>fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 assert.equal((await post({username:'admin',password})).status,403);
 assert.equal((await post({username:'admin',password},{Origin:'https://evil.example'})).status,403);
 for(let i=0;i<8;i++)assert.equal((await post({username:'missing',password:'wrong'},{Origin:origin,'X-Forwarded-For':`10.0.0.${i}`})).status,401);
 assert.equal((await post({username:'admin',password},{Origin:origin})).status,429);
}));

test('Logout closes private SSE while public program and LHM streams continue receiving production updates',()=>fixture(async({origin})=>{
 const session=await login(origin,'producer'),p=client(origin,session);
 const options={signal:AbortSignal.timeout(5000)};
 const control=await firstEvent(await p('/api/events',options));
 const preview=await firstEvent(await p('/api/output/events?channel=pause&bus=preview',options));
 const program=await firstEvent(await fetch(origin+'/api/output/events?channel=pause',options));
 const lhm=await firstEvent(await fetch(origin+'/api/lol/events',options));
 try{
  assert.equal((await p('/api/auth/logout',{method:'POST',body:{}})).status,200);
  for(const stream of [control,preview]){let text='';while(true){const {value,done}=await stream.reader.read();if(done)break;text+=new TextDecoder().decode(value);}assert.match(text,/auth-expired/);}
  const updated=await fetch(origin+'/api/action',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({channel:'pause',type:'timer',command:'set',seconds:123,revision:0})});assert.equal(updated.status,200);
  const programUpdate=await program.reader.read();assert.equal(programUpdate.done,false);assert.match(new TextDecoder().decode(programUpdate.value),/"remaining":123/);
  const lhmUpdate=await lhm.reader.read();assert.equal(lhmUpdate.done,false);assert.match(new TextDecoder().decode(lhmUpdate.value),/^data: /);
 }finally{await Promise.all([program.reader.cancel(),lhm.reader.cancel()]);}
}));
