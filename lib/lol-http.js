import {lolContext} from './lol.js';
export function createLolBridge({getState}){
 const origins=new Set((process.env.LOL_HUD_ORIGINS||'http://localhost:1349,http://127.0.0.1:1349').split(',').map(s=>s.trim()));
 const clients=new Set();
 const snapshot=()=>({schema:1,context:lolContext(getState()),serverTime:Date.now()});
 const publish=()=>{const value=`data: ${JSON.stringify(snapshot())}\n\n`;for(const res of clients)res.write(value);};
 const heartbeat=setInterval(publish,5000);heartbeat.unref();
 return {publish,close(){clearInterval(heartbeat);for(const res of clients)res.end();},updateAliases(state,b){
  if(b.revision!==state.revision)throw Object.assign(Error('Produktionen er ændret. Genindlæs siden.'),{status:409});
  const s=state.preview.studio,teams=[s.league?.team1,s.league?.team2].filter(Boolean);
  const allowed=new Set(teams.flatMap(t=>(t.players||[]).map(p=>`${t.id}:${p.name}`)));
  if(!b.aliases||typeof b.aliases!=='object'||Array.isArray(b.aliases))throw Error('Ugyldige spillerparringer');
  const next=structuredClone(state);next.lolAliases??={};
  for(const [key,value]of Object.entries(b.aliases)){if(!allowed.has(key)||typeof value!=='string'||value.length>100)throw Error('Ugyldig spillerparring');if(value.trim())next.lolAliases[key]=value.trim();else delete next.lolAliases[key];}
  next.revision++;return next;
 },async route(req,res,url,body,json){
  if(!url.pathname.startsWith('/api/lol/'))return false;
  if(['/api/lol/state','/api/lol/events'].includes(url.pathname)&&req.method==='GET'){
   if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host){if(!origins.has(req.headers.origin)){json(res,403,{error:'LHM origin er ikke tilladt'});return true;}res.setHeader('Access-Control-Allow-Origin',req.headers.origin);res.setHeader('Vary','Origin');}
   if(url.pathname.endsWith('/state'))json(res,200,snapshot());
   else{res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});clients.add(res);res.write(`data: ${JSON.stringify(snapshot())}\n\n`);req.on('close',()=>clients.delete(res));}
   return true;
  }
  json(res,404,{error:'Ukendt LoL-endpoint'});return true;
 }};
}
