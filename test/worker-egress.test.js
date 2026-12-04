import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRestrictedDraftPage,isAllowedHttpUrl,isAllowedWebSocketUrl,MAX_DELIVERED_RESPONSE_BYTES} from '../worker/egress-policy.mjs';

function fixture(){
 const events={},calls=[],primary={close:async()=>calls.push('close-primary')};
 const context={
  pages:()=>[],
  async route(pattern,handler){assert.equal(pattern,'**/*');this.http=handler;calls.push('route');},
  async routeWebSocket(pattern,handler){assert.equal(pattern,'**/*');this.socket=handler;calls.push('websocket');},
  on(event,handler){events[event]=handler;calls.push('listen:'+event);},
  async newPage(){assert.ok(this.http&&this.socket);calls.push('page');events.page(primary);return primary;}
 };
 return {context,events,calls,primary};
}
function requestRoute(url,page,{status=200,type='document',fetchError=false,missingFrame=false,location='',bodyBytes=2}={}){
 const calls=[],response={status:()=>status,headers:()=>({location}),body:async()=>Buffer.alloc(bodyBytes),dispose:async()=>calls.push(['dispose'])};
 const route={
  calls,
  request:()=>({url:()=>url,resourceType:()=>type,frame:()=>{if(missingFrame)throw Error('Frame not available');return {page:()=>page};}}),
  async abort(code){calls.push(['abort',code]);},
  async fetch(options){calls.push(['fetch',options]);if(fetchError)throw Error('Network failed');return response;},
  async fulfill(options){assert.equal(options.response,response);calls.push(['fulfill']);},
  async continue(){assert.fail('Unrestricted continue must never be used');}
 };
 return route;
}

test('Worker permits only exact trusted HTTPS/WSS hosts on the default port without credentials',()=>{
 for(const url of ['https://drafter.lol/draft/abc','https://DRAFTER.LOL:443/game-sized/champions/103-128.webp'])assert.equal(isAllowedHttpUrl(url),true,url);
 assert.equal(isAllowedWebSocketUrl('wss://drafter.lol/socket'),true);
 for(const url of ['http://drafter.lol','https://drafter.lol:8443','https://drafter.lol.evil.example','https://sub.drafter.lol','https://drafter.lol.','https://drafter.lol@evil.example','https://user:pass@drafter.lol','https://127.0.0.1','https://[::1]','https://169.254.169.254','https://10.0.0.1','file:///etc/passwd','data:text/html,test','javascript:alert(1)','invalid',null,{}])assert.equal(isAllowedHttpUrl(url),false,String(url));
 for(const url of ['ws://drafter.lol','wss://drafter.lol:8443','wss://127.0.0.1','wss://drafter.lol.evil.example','wss://user@drafter.lol','https://drafter.lol'])assert.equal(isAllowedWebSocketUrl(url),false,url);
});

test('Both context-wide policies are installed before the first page is created',async()=>{
 const {context,calls,primary}=fixture();
 assert.equal(await createRestrictedDraftPage(context),primary);
 assert.deepEqual(calls,['route','websocket','listen:page','page']);
 await assert.rejects(createRestrictedDraftPage({...context,pages:()=>[primary]}),/fresh context/);
});

test('Every request type is filtered, including private-network frames, fetches and subresources',async()=>{
 const {context,primary}=fixture();await createRestrictedDraftPage(context);
 for(const type of ['document','iframe','fetch','xhr','script','image','stylesheet','font','eventsource','other']){
  const forbidden=requestRoute('https://192.168.1.1/private',primary,{type});
  await context.http(forbidden);assert.deepEqual(forbidden.calls,[['abort','blockedbyclient']],type);
  const allowed=requestRoute('https://drafter.lol/resource',primary,{type});
  await context.http(allowed);
  assert.deepEqual(allowed.calls,[['fetch',{maxRedirects:0,maxRetries:0,timeout:15000}],['fulfill'],['dispose']],type);
 }
});

test('All redirects are stopped before delivery, including trusted-to-private and same-host redirects',async()=>{
 const {context,primary}=fixture();await createRestrictedDraftPage(context);
 for(const status of [300,301,302,303,307,308])for(const location of ['https://127.0.0.1/private','https://drafter.lol/next']){
  const route=requestRoute('https://drafter.lol/redirect',primary,{status,location});
  await context.http(route);
  assert.deepEqual(route.calls,[['fetch',{maxRedirects:0,maxRetries:0,timeout:15000}],['abort','blockedbyclient'],['dispose']]);
 }
});

test('Popup requests are blocked before their page event and all extra pages are closed',async()=>{
 const {context,events,primary}=fixture();await createRestrictedDraftPage(context);
 let closed=0;const popup={close:async()=>{closed++;}};
 for(const url of ['https://drafter.lol/popup','https://127.0.0.1/private']){
  const route=requestRoute(url,popup);await context.http(route);
  assert.deepEqual(route.calls,[['abort','blockedbyclient']]);
 }
 events.page(popup);await Promise.resolve();assert.equal(closed,1);
 const noFrame=requestRoute('https://drafter.lol/popup',primary,{missingFrame:true});
 await context.http(noFrame);assert.deepEqual(noFrame.calls,[['abort','blockedbyclient']]);
});

test('Unknown or cleartext WebSockets close without making a server connection',async()=>{
 const {context}=fixture();await createRestrictedDraftPage(context);
 for(const url of ['ws://drafter.lol/socket','wss://127.0.0.1/socket','wss://evil.example/socket']){
  let closed=0;
  await context.socket({url:()=>url,connectToServer:()=>assert.fail('Blocked socket connected'),close:async options=>{assert.equal(options.code,1008);closed++;}});
  assert.equal(closed,1);
 }
 let connected=0;
 await context.socket({url:()=> 'wss://drafter.lol/socket',connectToServer:()=>{connected++;},close:()=>assert.fail('Allowed socket closed')});
 assert.equal(connected,1);
});

test('Fetch failures abort instead of falling back to unrestricted network access',async()=>{
 const {context,primary}=fixture();await createRestrictedDraftPage(context);
 const route=requestRoute('https://drafter.lol/resource',primary,{fetchError:true});await context.http(route);
 assert.deepEqual(route.calls,[['fetch',{maxRedirects:0,maxRetries:0,timeout:15000}],['abort','blockedbyclient']]);
});

test('Response delivery has an eight-MiB limit and rejected response buffers are disposed',async()=>{
 const {context,primary}=fixture();await createRestrictedDraftPage(context);
 const accepted=requestRoute('https://drafter.lol/asset',primary,{bodyBytes:MAX_DELIVERED_RESPONSE_BYTES});
 await context.http(accepted);assert.deepEqual(accepted.calls.slice(1),[['fulfill'],['dispose']]);
 const oversized=requestRoute('https://drafter.lol/asset',primary,{bodyBytes:MAX_DELIVERED_RESPONSE_BYTES+1});
 await context.http(oversized);assert.deepEqual(oversized.calls.slice(1),[['abort','blockedbyclient'],['dispose']]);
});
