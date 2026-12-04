import {lolContext} from './lol.js';
import {isIP} from 'node:net';
import {createLiveClientStatsGetter} from './live-client-stats.js';
import {createSseClient} from './sse.js';
const isLoopback=address=>{const ip=address?.startsWith('::ffff:')?address.slice(7):address;return ip==='::1'||(isIP(ip||'')===4&&ip.startsWith('127.'));};
export function createLolBridge({getState,readStats=createLiveClientStatsGetter()}){
 const origins=new Set((process.env.LOL_HUD_ORIGINS||'http://localhost:1349,http://127.0.0.1:1349').split(',').map(s=>s.trim()));
 const clients=new Set();
 const snapshot=()=>({schema:1,context:lolContext(getState()),serverTime:Date.now()});
 const publish=()=>{const value=`data: ${JSON.stringify(snapshot())}\n\n`;for(const client of clients)client.send(value);};
 const heartbeat=setInterval(()=>{const value=`data: ${JSON.stringify(snapshot())}\n\n`;for(const client of clients)client.heartbeat(value);},5000);heartbeat.unref();
 return {publish,close(){clearInterval(heartbeat);for(const client of clients)client.close();},updateAliases(state,b){
  if(b.revision!==state.revision)throw Object.assign(Error('Produktionen er ændret. Genindlæs siden.'),{status:409});
  const context=lolContext(state),teams=[context?.blue,context?.red].filter(Boolean);
  const allowed=new Set(teams.flatMap(t=>(t.players||[]).map(p=>`${t.id}:${p.name}`)));
  if(!b.aliases||typeof b.aliases!=='object'||Array.isArray(b.aliases))throw Error('Ugyldige spillerparringer');
  const next=structuredClone(state);next.lolAliases??={};
  for(const [key,value]of Object.entries(b.aliases)){if(!allowed.has(key)||typeof value!=='string'||value.length>100)throw Error('Ugyldig spillerparring');if(value.trim())next.lolAliases[key]=value.trim();else delete next.lolAliases[key];}
  next.revision++;return next;
 },async route(req,res,url,body,json){
  if(!url.pathname.startsWith('/api/lol/'))return false;
  if(['/api/lol/state','/api/lol/events','/api/lol/player-stats'].includes(url.pathname)&&req.method==='GET'){
   if(req.headers.origin){let sameHost=false;try{sameHost=new URL(req.headers.origin).host===req.headers.host;}catch{}
    if(!sameHost){if(!origins.has(req.headers.origin)){json(res,403,{error:'LHM origin er ikke tilladt'});return true;}res.setHeader('Access-Control-Allow-Origin',req.headers.origin);res.setHeader('Vary','Origin');}}
   if(url.pathname==='/api/lol/player-stats'){
    res.setHeader('Cache-Control','no-store');
    const forwarded=['forwarded','x-forwarded-for','x-real-ip'].some(header=>Object.hasOwn(req.headers,header));
    if(!isLoopback(req.socket?.remoteAddress)||forwarded){json(res,403,{error:'Spillerstatistik er kun tilgængelig lokalt'});return true;}
    try{json(res,200,await readStats());}catch{json(res,503,{error:'LoL-spillerstatistik er ikke tilgængelig'});}
   }
   else if(url.pathname.endsWith('/state'))json(res,200,snapshot());
   else{res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});const client=createSseClient(res,{onClose:()=>clients.delete(client)});clients.add(client);client.send(`data: ${JSON.stringify(snapshot())}\n\n`);}
   return true;
  }
  json(res,404,{error:'Ukendt LoL-endpoint'});return true;
 }};
}
