// Only Drafter's own origin is evidenced by the room URL and relative assets.
// Add other hosts here only after verifying an actual application dependency.
const trustedHosts=new Set(['drafter.lol']);
export const MAX_DELIVERED_RESPONSE_BYTES=8*1024*1024;

function trustedUrl(value,protocol){
 if(typeof value!=='string')return false;
 try{
  const url=new URL(value);
  return url.protocol===protocol&&trustedHosts.has(url.hostname)&&!url.port&&!url.username&&!url.password;
 }catch{return false;}
}
export const isAllowedHttpUrl=value=>trustedUrl(value,'https:');
export const isAllowedWebSocketUrl=value=>trustedUrl(value,'wss:');

const abort=async route=>{try{await route.abort('blockedbyclient');}catch{/* The page may already be closed. */}};

export async function createRestrictedDraftPage(context){
 if(context.pages().length)throw Error('Worker egress policy requires a fresh context');
 let primaryPage=null;

 // Context-level interception covers subframes, fetches and the first popup
 // request. Unowned requests fail closed, including navigation before a frame
 // exists. The worker's own first navigation starts from an existing blank page.
 await context.route('**/*',async route=>{
  let response;
  try{
   const request=route.request();
   if(!isAllowedHttpUrl(request.url())||!primaryPage||request.frame().page()!==primaryPage)return await abort(route);
   // route.continue() follows redirects without re-running this policy. Fetch
   // one response only, and never deliver a redirect for Chromium to follow.
   response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:15000});
   if(response.status()>=300&&response.status()<400)return await abort(route);
   // This caps delivery only: route.fetch buffers before returning. A hard
   // process memory/egress boundary still requires external resource controls.
   if((await response.body()).byteLength>MAX_DELIVERED_RESPONSE_BYTES)return await abort(route);
   await route.fulfill({response});
  }catch{await abort(route);}
  finally{try{await response?.dispose();}catch{/* Context shutdown may dispose it first. */}}
 });
 await context.routeWebSocket('**/*',async socket=>{
  if(isAllowedWebSocketUrl(socket.url())){
   // Native browser WebSocket handshakes reject redirects (Fetch redirect:error).
   socket.connectToServer();
  }else{
   try{await socket.close({code:1008,reason:'Worker egress policy'});}catch{/* Context shutdown. */}
  }
 });
 context.on('page',opened=>{
  if(!primaryPage)primaryPage=opened;
  else if(opened!==primaryPage)void opened.close().catch(()=>{});
 });
 const page=await context.newPage();
 // Also retain the returned page explicitly; no navigation occurs until return.
 primaryPage=page;
 return page;
}
