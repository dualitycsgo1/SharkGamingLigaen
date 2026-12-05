import {createServer} from 'node:http';
import {createLiveClientStatsGetter} from './live-client-stats.js';
import {isDirectLoopbackRequest} from './local-access.js';

const allowedOrigins=new Set(['http://localhost:1349','http://127.0.0.1:1349']);
const paths=new Set(['/api/lol/player-stats','/health']);

function json(res,status,data){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify(data));
}

// No configurable bind address, upstream, credentials, controller or state store.
// Browser access is limited to the two local LHM origins. Origin-less direct
// loopback calls remain available to local health checks and command-line tools.
export function createLocalStatsHandler({readStats=createLiveClientStatsGetter()}={}){
 return async function localStats(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Vary','Origin');
  const port=req.socket?.localPort,host=req.headers.host?.toLowerCase();
  const localHost=['127.0.0.1:'+port,'localhost:'+port].includes(host)||(port===80&&['127.0.0.1','localhost'].includes(host));
  if(!isDirectLoopbackRequest(req)||!Number.isInteger(port)||!localHost){
   json(res,403,{error:'Statistikservicen accepterer kun direkte lokale forbindelser.'});return;
  }
  const origin=req.headers.origin;
  if(origin!==undefined&&!allowedOrigins.has(origin)||origin===undefined&&req.headers['sec-fetch-site']==='cross-site'){
   json(res,403,{error:'Kun den lokale LHM HUD har browseradgang.'});return;
  }
  if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
  // Match exact paths: query strings never select an alternative upstream.
  if(!paths.has(req.url)){
   json(res,404,{error:'Endpointet findes ikke.'});return;
  }
  if(req.method==='OPTIONS'){
   const requestedHeaders=String(req.headers['access-control-request-headers']||'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean);
   const privateNetwork=req.headers['access-control-request-private-network'];
   if(!origin||req.headers['access-control-request-method']!=='GET'||requestedHeaders.some(header=>header!=='accept')||privateNetwork!==undefined&&privateNetwork!=='true'){
    json(res,403,{error:'Denne browserforespørgsel er ikke tilladt.'});return;
   }
   res.setHeader('Access-Control-Allow-Methods','GET');
   if(requestedHeaders.length)res.setHeader('Access-Control-Allow-Headers','Accept');
   // Chromium PNA is granted only after both the local Host and LHM Origin pass.
   if(privateNetwork==='true')res.setHeader('Access-Control-Allow-Private-Network','true');
   res.writeHead(204);res.end();return;
  }
  if(req.method!=='GET'){
   res.setHeader('Allow','GET, OPTIONS');json(res,405,{error:'Kun GET er tilladt.'});return;
  }
  if(req.url==='/health'){
   json(res,200,{service:'shark-liga-statistik',status:'ok'});return;
  }
  try{json(res,200,await readStats());}
  catch{json(res,503,{error:'LoL-spillerstatistik er ikke tilgængelig'});}
 };
}

export function createLocalStatsServer(options){
 const server=createServer({maxHeaderSize:8192},createLocalStatsHandler(options));
 server.headersTimeout=5000;server.requestTimeout=5000;server.keepAliveTimeout=2000;
 return server;
}
