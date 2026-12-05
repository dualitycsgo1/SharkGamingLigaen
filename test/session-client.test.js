import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSessionClient,safeReturnPath,mountLoginForm} from '../public/session-client.js';
import {renderServerSettings} from '../public/server-settings.js';

const active=(role='producer')=>({authenticated:true,user:{username:role,role},csrfToken:'test-session-csrf'});
const response=(data,status=200)=>({ok:status<400,status,json:async()=>data});
function clientWith(fetcher,pathname='/'){
 const redirects=[];let cleared=0;
 const client=createSessionClient({fetcher,location:{pathname,replace:path=>redirects.push(path)},onUnauthorized:()=>cleared++});
 return {client,redirects,get cleared(){return cleared;}};
}
const element=value=>({value:value||'',textContent:'Log ind',disabled:false,attributes:{},setAttribute(name,value){this.attributes[name]=value;}});
const submit=form=>form.onsubmit({preventDefault(){}});

test('Login return destinations are limited to the two local controller pages',()=>{
 assert.equal(safeReturnPath('/lhm.html?next=https://evil.example#fragment'),'/lhm.html');
 assert.equal(safeReturnPath('/index.html'),'/');
 for(const value of ['https://evil.example','//evil.example','/\\evil.example','/%2f%2fevil.example','/\n/evil.example','/api/state','/login?next=//evil.example','javascript:alert(1)',null])assert.equal(safeReturnPath(value),'/');
});

test('Session requests use cookies and mutation CSRF headers without any Bearer access key',async()=>{
 const calls=[],view=clientWith(async(path,options)=>{calls.push({path,options});return response(path==='/api/auth/session'?active('admin'):{ok:true});});
 assert.deepEqual(await view.client.requireSession(),{username:'admin',role:'admin'});
 await view.client.request('/api/settings',{method:'POST',data:{googleSheetsApiKey:'test-key'}});
 await view.client.request('/api/auth/users/someone',{method:'DELETE',data:{}});
 for(const {options} of calls){assert.equal(options.credentials,'same-origin');assert.equal(options.headers.Authorization,undefined);}
 assert.equal(calls[0].options.headers['X-CSRF-Token'],undefined);
 assert.equal(calls[1].options.headers['X-CSRF-Token'],'test-session-csrf');assert.equal(calls[2].options.headers['X-CSRF-Token'],'test-session-csrf');
 assert.deepEqual(JSON.parse(calls[1].options.body),{googleSheetsApiKey:'test-key'});assert.deepEqual(view.redirects,[]);
});

test('Login trims only the username, preserves the password and returns no CSRF token to the UI',async()=>{
 let request;const view=clientWith(async(path,options)=>{request={path,options};return response(active());});
 assert.deepEqual(await view.client.login({username:' producer ',password:' password with spaces '}),{username:'producer',role:'producer'});
 assert.equal(request.path,'/api/auth/login');assert.deepEqual(JSON.parse(request.options.body),{username:'producer',password:' password with spaces '});assert.equal(request.options.headers['X-CSRF-Token'],undefined);assert.equal(view.client.getUser().csrfToken,undefined);
});

test('Private 401 and logged-out session responses clear the page and redirect once to a safe login destination',async()=>{
 const view=clientWith(async()=>response({error:'expired'},401),'/lhm.html');
 await assert.rejects(view.client.request('/api/state'),error=>error.status===401);
 await assert.rejects(view.client.request('/api/state'),error=>error.status===401);
 assert.deepEqual(view.redirects,['/login?next=%2Flhm.html']);assert.equal(view.cleared,1);assert.equal(view.client.getUser(),null);
 const loggedOut=clientWith(async()=>response({authenticated:false,user:null}));assert.equal(await loggedOut.client.requireSession(),null);assert.deepEqual(loggedOut.redirects,['/login?next=%2F']);
});

test('Wrong login, forbidden settings and network failures do not redirect away from their error message',async()=>{
 const view=clientWith(async()=>response({error:'denied'},401));
 await assert.rejects(view.client.login({username:'producer',password:'wrong'}),error=>error.status===401);assert.deepEqual(view.redirects,[]);
 const forbidden=clientWith(async()=>response({error:'Kun administratorer'},403));await assert.rejects(forbidden.client.request('/api/settings',{method:'POST',data:{}}),/administratorer/);assert.deepEqual(forbidden.redirects,[]);
 const offline=clientWith(async()=>{throw new TypeError('Network unavailable');});await assert.rejects(offline.client.requireSession(),/Network unavailable/);assert.deepEqual(offline.redirects,[]);
});

test('Logout posts CSRF, clears the session and prevents a delayed session check from restoring it',async()=>{
 let checks=0,resolveOld,logout;
 const view=clientWith(async(path,options)=>{
  if(path==='/api/auth/session'&&++checks===2)return new Promise(resolve=>{resolveOld=resolve;});
  if(path==='/api/auth/logout'){logout=options;return response({ok:true});}
  return response(active());
 });
 await view.client.requireSession();const pending=view.client.requireSession();await view.client.logout();resolveOld(response(active()));
 assert.equal(await pending,null);assert.equal(view.client.getUser(),null);assert.equal(logout.headers['X-CSRF-Token'],'test-session-csrf');assert.deepEqual(view.redirects,['/login']);
});

test('Login form waits for completion, blocks double submission and sanitizes next without storing credentials',async()=>{
 const form=element(),username=element(' producer '),password=element('test-password-123'),button=element(),status=element(),navigations=[];
 let release,calls=0;
 mountLoginForm({form,username,password,button,status,client:{login:()=>{calls++;return new Promise(resolve=>{release=resolve;});}},next:'//evil.example',navigate:value=>navigations.push(value)});
 const pending=submit(form);await submit(form);assert.equal(calls,1);assert.equal(button.disabled,true);assert.deepEqual(navigations,[]);
 release({username:'producer',role:'producer'});assert.equal(await pending,true);assert.deepEqual(navigations,['/']);assert.equal(password.value,'');assert.equal(button.disabled,false);
});

test('Login errors remain in the form and can be retried',async()=>{
 const form=element(),username=element('producer'),password=element('wrong'),button=element(),status=element();let calls=0;
 mountLoginForm({form,username,password,button,status,client:{login:async()=>{calls++;throw Object.assign(Error('Sensitive internal detail'),{status:401});}},navigate:()=>assert.fail('Denied login cannot navigate')});
 assert.equal(await submit(form),false);assert.equal(status.textContent,'Forkert brugernavn eller adgangskode.');assert.equal(password.value,'wrong');assert.equal(button.disabled,false);
 await submit(form);assert.equal(calls,2);
});

test('Producer settings render bridge controls only, even if a response accidentally contains admin fields',()=>{
 const data={googleSheetsKeyConfigured:true,users:[{username:'admin',role:'admin'}],bridge:{workerEnabled:false,workerAvailable:true,workerStatus:'idle'}};
 const html=renderServerSettings(data,{username:'producer',role:'producer'});
 assert.match(html,/data-bridge-form|data-show-bridge|data-rotate-bridge/);assert.doesNotMatch(html,/data-sheets-form|data-new-user-form|data-user-form|name="googleSheetsApiKey"/);
});

test('Admin settings expose blank replacement fields and escaped users, and protect the final admin in the UI',()=>{
 const name='<img src=x onerror=alert(1)>',data={googleSheetsKeyConfigured:true,googleSheetsApiKey:'must-never-be-rendered',users:[{username:name,role:'admin'}],bridge:{workerEnabled:false,workerAvailable:false}};
 const html=renderServerSettings(data,{username:name,role:'admin'});
 assert.match(html,/data-sheets-form/);assert.match(html,/data-new-user-form/);assert.match(html,/Konfigureret/);assert.match(html,/Den gemte nøgle vises aldrig/);assert.doesNotMatch(html,/must-never-be-rendered|<img src=x/);assert.match(html,/&lt;img/);assert.match(html,/data-remove-user="[^"]*" disabled data-locked="true"/);assert.match(html,/data-locked="true"/);
});

test('Controller, login and player pairing contain HUD-download links and no producer-key entry or storage reads',()=>{
 const files=['index.html','login.html','lhm.html'];
 for(const file of files){const html=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');assert.match(html,/https:\/\/github\.com\/dualitycsgo1\/SharkGamingLigaen\/releases\/tag\/HUD/);assert.doesNotMatch(html,/id="token"|Producentnøgle/);}
 for(const file of ['control.js','lhm-controls.js','login.js','session-client.js']){
  const js=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');assert.doesNotMatch(js,/sessionStorage\.(?:getItem|setItem)|Authorization:\s*`Bearer/);
 }
});
