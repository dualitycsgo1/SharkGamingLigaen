import {createLolBridge} from './lib/lol-http.js';
import {migrateLolMatch} from './lib/lol.js';
import {migrateCountdown} from './lib/countdown.js';
import {seriesSummary} from './lib/series.js';
import {createAuthService} from './lib/auth.js';
import {createServiceConfig} from './lib/service-config.js';
import {outputState} from './lib/output-state.js';
import {createSseClient} from './lib/sse.js';
import {interviewScene} from './lib/interview.js';
import {championImages} from './lib/champion-images.js';
import {spawn} from 'node:child_process';
import {setupProduction,productionContext} from './lib/broadcast.js';
import http from 'node:http';
import {createLeagueService,hydrateScene,selection} from './lib/leagues.js';
import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep,posix} from 'node:path';
import {timingSafeEqual} from 'node:crypto';
import {defaults,apply,parseRoom,fromDrafter,draftFields,channels} from './lib/state.js';
const root=fileURLToPath(new URL('.',import.meta.url));
const host=process.env.HOST||'127.0.0.1', port=Number(process.env.PORT||3000), controlToken=process.env.CONTROL_TOKEN||'';
const dir=resolve(process.env.DATA_DIR||resolve(root,'.data'));mkdirSync(dir,{recursive:true});
const serviceConfig=createServiceConfig({dir});
const auth=await createAuthService({dir,controlToken,secureCookie:process.env.AUTH_SECURE_COOKIE==='true',publicOrigin:process.env.AUTH_PUBLIC_ORIGIN||''});
if(!['127.0.0.1','localhost','::1'].includes(host)&&!auth.configured()&&controlToken.length<24)throw Error('Remote binding kræver login-brugere eller CONTROL_TOKEN med mindst 24 tegn');
const getChampionImage=championImages({config:JSON.parse(readFileSync(resolve(root,'config/champions.json'),'utf8')),dir});
const stateFile=resolve(dir,'state.json');
const leagueConfigs=JSON.parse(readFileSync(resolve(root,'config/leagues.json'),'utf8'));
const leagueLogos=JSON.parse(readFileSync(resolve(root,'config/team-logos.json'),'utf8'));
const leagues=createLeagueService({configs:leagueConfigs,logos:leagueLogos,apiKey:()=>serviceConfig.get().googleSheetsApiKey,dir});
let state=defaults();
if(existsSync(stateFile)){state=JSON.parse(readFileSync(stateFile,'utf8'));if(state.version!==1)throw Error('Ukendt state-version');}
for(const bus of ['preview','program'])state[bus].interview??=structuredClone(defaults().preview.interview);
state.blackout.interview??=false;
const countdownMigrated=migrateCountdown(state),lolMigrated=migrateLolMatch(state);
if(countdownMigrated||lolMigrated){writeFileSync(stateFile+'.tmp',JSON.stringify(state));renameSync(stateFile+'.tmp',stateFile);}
let bridgeToken=serviceConfig.get().bridgeToken;
const workerAvailable=existsSync(resolve(root,'worker/node_modules/playwright'));
let workerProcess,workerEnabled=serviceConfig.get().workerEnabled&&workerAvailable;
let worker={enabled:workerEnabled,status:workerEnabled?'starting':'unavailable',updatedAt:Date.now()};
const clients=new Set();
const lol=createLolBridge({dir,getState:()=>state});
const equal=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&timingSafeEqual(x,y);};
const controllerState=()=>({...state,worker,serverTime:Date.now(),protected:true});
function broadcast(){lol.publish();for(const entry of clients)entry.client.send(`data: ${JSON.stringify(entry.snapshot())}\n\n`);}
function save(next){writeFileSync(stateFile+'.tmp',JSON.stringify(next));renameSync(stateFile+'.tmp',stateFile);state=next;broadcast();}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>65536)throw Object.assign(Error('Request for stor'),{status:413});}try{return JSON.parse(raw);}catch{throw Error('Ugyldig JSON');}}
function authorize(req,options={}){return auth.authorize(req,{mutation:!['GET','HEAD'].includes(req.method),...options});}
function stream(res,snapshot,principal){
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
 let keep,detach=()=>{};const entry={snapshot};
 entry.client=createSseClient(res,{onClose:()=>{clearInterval(keep);detach();clients.delete(entry);}});clients.add(entry);
 detach=auth.track(principal,()=>{entry.client.send('event: auth-expired\ndata: {}\n\n');entry.client.close();});
 keep=setInterval(()=>entry.client.heartbeat(': keepalive\n\n'),15000);keep.unref();entry.client.send(`data: ${JSON.stringify(snapshot())}\n\n`);
}
const bridgeSettings=()=>({workerEnabled:serviceConfig.get().workerEnabled,workerAvailable,workerStatus:worker.status,keyConfigured:!!bridgeToken});
const settingsFor=principal=>principal.user.role==='admin'?{googleSheetsKeyConfigured:!!serviceConfig.get().googleSheetsApiKey,users:auth.listUsers(),bridge:bridgeSettings()}:{bridge:bridgeSettings()};
let lastImport=0;
const server=http.createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost');
  const decoded=decodeURIComponent(url.pathname);if(decoded.includes('\0'))return json(res,400,{error:'Ugyldig sti'});
  const pathname=posix.normalize(decoded.replaceAll('\\','/'));
  if(pathname.includes(':')||pathname.split('/').some(part=>/[. ]$/.test(part)))return json(res,400,{error:'Ugyldig sti'});
  url.pathname=pathname;
  // Prevent DNS rebinding on the default local-only server.
  if(['127.0.0.1','localhost','::1'].includes(host)&&!['localhost','127.0.0.1','[::1]'].includes(new URL('http://'+req.headers.host).hostname))return json(res,403,{error:'Ukendt host'});
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(req.method==='GET'&&pathname==='/api/auth/session')return json(res,200,auth.info(req));
  if(req.method==='POST'&&pathname==='/api/auth/login')return json(res,200,await auth.login(req,res,await body(req)));
  if(req.method==='POST'&&pathname==='/api/auth/logout')return json(res,200,auth.logout(req,res));
  if(req.method==='GET'&&pathname==='/api/settings'){const principal=authorize(req);return json(res,200,settingsFor(principal));}
  if(req.method==='POST'&&pathname==='/api/settings'){const principal=authorize(req,{admin:true});serviceConfig.updateAdmin(await body(req));return json(res,200,settingsFor(principal));}
  if(req.method==='POST'&&pathname==='/api/settings/bridge'){const principal=authorize(req);const input=await body(req);serviceConfig.updateBridge(input);bridgeToken=serviceConfig.get().bridgeToken;configureWorker();broadcast();return json(res,200,{bridge:bridgeSettings()});}
  if(req.method==='POST'&&pathname==='/api/auth/users'){authorize(req,{admin:true});return json(res,200,{users:await auth.upsert(await body(req))});}
  const userPath=pathname.match(/^\/api\/auth\/users\/([^/]+)$/);
  if(req.method==='DELETE'&&userPath){authorize(req,{admin:true});return json(res,200,{users:auth.remove(userPath[1])});}
  if(req.method==='GET'&&['/api/output/state','/api/output/events'].includes(pathname)){
   const channel=url.searchParams.get('channel'),bus=url.searchParams.get('bus')||'program';
   const snapshot=()=>outputState(state,{channel,bus});snapshot();
   const principal=bus==='preview'?authorize(req):null;
   if(pathname.endsWith('/state'))return json(res,200,snapshot());
   stream(res,snapshot,principal);return;
  }
  if(await lol.route(req,res,url,body,json))return;
  const championPath=url.pathname.match(/^\/champions\/([A-Za-z0-9]+)\/(portrait|icon)$/);
  if(req.method==='GET'&&championPath){const data=await getChampionImage(championPath[1],championPath[2]);res.writeHead(200,{'Content-Type':championPath[2]==='portrait'?'image/jpeg':'image/png','Cache-Control':'public, max-age=86400'});res.end(data);return;}
  if(req.method==='GET'&&url.pathname==='/api/state'){authorize(req);return json(res,200,controllerState());}
  if(req.method==='GET'&&url.pathname==='/api/events'){
   stream(res,controllerState,authorize(req));return;
  }
  if(req.method==='POST'&&url.pathname==='/api/worker-status'){if(!equal(req.headers.authorization,`Bearer ${bridgeToken}`))return json(res,401,{error:'Forkert bridge-nøgle'});const b=await body(req);if(!['idle','starting','opening','connected','waiting','retrying','blocked'].includes(b.status))throw Error('Ukendt workerstatus');worker={enabled:true,status:b.status,updatedAt:Date.now()};broadcast();return json(res,200,{ok:true});}
  if(req.method==='GET'&&url.pathname==='/api/bridge-config'){if(!equal(req.headers.authorization,`Bearer ${bridgeToken}`))return json(res,401,{error:'Forkert bridge-nøgle'});return json(res,200,{room:state.setup?.room||'',game:state.setup?.game||1});}
  if(req.method==='POST'&&url.pathname==='/api/bridge'){
   if(!equal(req.headers.authorization,`Bearer ${bridgeToken}`))return json(res,401,{error:'Forkert bridge-nøgle'});
   const b=await body(req),room=parseRoom(b.room),game=Number(b.game);if(!Number.isInteger(game)||game<1||game>5)throw Error('Ugyldigt spil');
   const data=draftFields(b.data),next=structuredClone(state);next.bridge={room,game,data,provider:b.provider==='worker'?'worker':'extension',receivedAt:Date.now()};
   for(const bus of ['preview','program']){const s=next[bus].studio;if(s.source==='bridge'&&s.room===room&&s.game===game&&(bus==='preview'||s.follow)){Object.assign(s,data,s.production?{team1:s.team1,team2:s.team2}:{});if(s.league){if(s.league.team1?.name!==s.team1)s.league.team1=null;if(s.league.team2?.name!==s.team2)s.league.team2=null;}}}
   // Heartbeats should not invalidate the editor's optimistic revision.
   if(JSON.stringify(next.preview)!==JSON.stringify(state.preview)||JSON.stringify(next.program)!==JSON.stringify(state.program))next.revision++;
   save(next);return json(res,200,{ok:true});
  }
  if(req.method==='POST'){
   authorize(req);
   if(url.pathname==='/api/lhm/aliases'){const b=await body(req);save(lol.updateAliases(state,b));return json(res,200,state);}
   if(url.pathname==='/api/bridge-key')return json(res,200,{key:bridgeToken,workerEnabled,workerStatus:worker.status});
   const b=await body(req);
   if(url.pathname==='/api/leagues')return json(res,200,{leagues:leagues.list(),configured:leagues.configured});
   if(url.pathname==='/api/setup'){save(setupProduction(state,b,await leagues.get(b.leagueId,true)));return json(res,200,state);}
   if(url.pathname==='/api/league')return json(res,200,await leagues.get(b.id,b.refresh===true));
   if(url.pathname==='/api/action'){
    if(b.type==='stage'&&b.channel==='interview'){
     if(!state.setup)throw Error('Vælg en kamp i Setup først');
     b.scene=interviewScene(await leagues.get(state.setup.leagueId),state.setup,b.scene?.playerKey||'');
    }else if(b.type==='stage'&&b.channel!=='ingame'){
     const submitted=b.scene,previous=state.preview[b.channel];
     const choice=selection(b.scene?.selection);
     const league=choice?await leagues.get(choice.leagueId):null;
     b.scene=hydrateScene({...b.scene,selection:choice,league:null,production:null},league);
     // Keep the format selected in Setup when staging another graphic. A Sheets
     // refresh must not silently replace a manually selected series format.
     if(b.scene.league?.match&&choice?.leagueId===state.setup?.leagueId&&choice.matchId===state.setup?.matchId&&state.setup?.series?.format){
      const summary=seriesSummary(state.setup.series),match=b.scene.league.match;
      b.scene.league.match={...match,format:summary.format,score1:summary.scores[match.team1Id],score2:summary.scores[match.team2Id],completed:summary.completed};
     }
     if(league&&b.scene.league?.match)b.scene.production=productionContext(league,b.scene.league.match);
     // Keep the producer's scores when editing the same match; hydrateScene supplies
     // Sheets scores only when selecting a different match. Convert to sheet order
     // before applying the requested blue/red orientation below.
     if(b.channel==='studio'&&choice&&previous.league?.id===choice.leagueId&&previous.league?.match?.id===choice.matchId){
      [b.scene.score1,b.scene.score2]=previous.swapSides?[submitted.score2,submitted.score1]:[submitted.score1,submitted.score2];
     }
     if(b.channel==='studio'&&b.scene.swapSides&&b.scene.league){const scene=b.scene;[scene.team1,scene.team2]=[scene.team2,scene.team1];[scene.score1,scene.score2]=[scene.score2,scene.score1];[scene.league.team1,scene.league.team2]=[scene.league.team2,scene.league.team1];}
    }
    save(apply(state,b));return json(res,200,state);
   }
   if(url.pathname==='/api/drafter'){
    const id=parseRoom(b.room),game=Number(b.game);if(!Number.isInteger(game)||game<1||game>5)throw Error('Ugyldigt spil');
    const test=['test-draft-id','test-series-id'].includes(id);
    if(!test&&!process.env.DRAFTER_API_KEY)throw Error('DRAFTER_API_KEY mangler i .env. Live bruger browser-bridge; API-import kræver abonnement.');
    if(Date.now()-lastImport<3000)throw Error('Vent tre sekunder mellem importer');lastImport=Date.now();
    const response=await fetch(`https://api.drafter.lol/api/${test?'test/draft-data':'drafts'}/${encodeURIComponent(id)}`,{headers:{Authorization:`Bearer ${test?'DRAFTER-KEY123':process.env.DRAFTER_API_KEY}`},signal:AbortSignal.timeout(10000),redirect:'error'});
    if(!response.ok)throw Error(`Drafter API: ${response.status}${response.status===404?' – draft ikke afsluttet eller ukendt ID':''}`);
    return json(res,200,{data:fromDrafter(await response.json(),game)});
   }
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Metode ikke tilladt'});
  let path=pathname==='/'?'/index.html':pathname;
  if(path==='/login')path='/login.html';
  const securityPath=path.toLowerCase();
  const privatePage=['/index.html','/lhm.html'].includes(securityPath)||(/^\/output\/(pause|studio|ingame|interview)$/.test(securityPath)&&url.searchParams.get('bus')==='preview')||(securityPath==='/output.html'&&url.searchParams.get('bus')==='preview');
  if(privatePage&&!auth.identify(req)){res.writeHead(302,{Location:'/login?next='+encodeURIComponent(pathname+url.search),'Cache-Control':'no-store'});res.end();return;}
  if(/^\/output\/(pause|studio|ingame|interview)$/.test(path))path='/output.html';
  const base=resolve(root,'public'),file=resolve(base,'.'+path);
  if(!file.startsWith(base+sep))return json(res,403,{error:'Afvist sti'});
  const data=readFileSync(file),type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'}[extname(file)]||'application/octet-stream';
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','Content-Security-Policy':"default-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'"});res.end(req.method==='HEAD'?undefined:data);
 }catch(error){if(res.headersSent){res.end();return;}json(res,error.code==='ENOENT'?404:error.status||400,{error:error.code==='ENOENT'?'Ikke fundet':error.message});}
});
function configureWorker(){
 const old=workerProcess;workerProcess=null;old?.kill('SIGTERM');
 workerEnabled=serviceConfig.get().workerEnabled&&workerAvailable;
 worker={enabled:workerEnabled,status:workerEnabled?'starting':'unavailable',updatedAt:Date.now()};
 if(!workerEnabled)return;
 const child=spawn(process.execPath,[resolve(root,'worker/run.mjs')],{cwd:root,env:{PATH:process.env.PATH,HOME:process.env.HOME,PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH||resolve(root,'.data/browsers'),SHARK_SERVER:`http://${host==='::1'?'[::1]':'127.0.0.1'}:${server.address().port}`,BRIDGE_TOKEN:bridgeToken},stdio:['ignore','ignore','pipe']});workerProcess=child;
 child.stderr.on('data',()=>{if(workerProcess===child){worker.status='retrying';broadcast();}});child.on('exit',()=>{if(workerProcess===child){worker.status='stopped';broadcast();}});
}
server.listen(port,host,()=>{console.log(`Shark Control: http://${host}:${server.address().port}\nOBS: /output/pause · /output/studio · /output/ingame · /output/interview`);configureWorker();});
function shutdown(){auth.close();lol.close();workerProcess?.kill('SIGTERM');for(const entry of clients)entry.client.close();server.close(()=>process.exit(0));}process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
