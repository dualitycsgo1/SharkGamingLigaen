import {pathToFileURL} from 'node:url';
import {createLocalStatsServer} from '../lib/local-stats-http.js';

export function statsPort(args){
 if(!args.length)return 3000;
 const value=args.length===2&&args[0]==='--port'?args[1]:args.length===1&&args[0].startsWith('--port=')?args[0].slice(7):'';
 if(!/^[1-9]\d{0,4}$/.test(value)||Number(value)>65535)throw Error('Brug: node scripts/stats-server.mjs [--port 3001]. Porten skal være 1–65535.');
 return Number(value);
}

export async function startStatsServer({port=3000,...options}={}){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Ugyldig statistikport.');
 const server=createLocalStatsServer(options);
 await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(port,'127.0.0.1',()=>{server.off('error',reject);resolve();});
 });
 return server;
}

async function main(){
 const args=process.argv.slice(2);
 if(args.length===1&&['--help','-h'].includes(args[0])){
  console.log('Lokal LoL-statistik: node scripts/stats-server.mjs [--port 3001]\nStandard: http://127.0.0.1:3000. Ingen .env eller VPS-forbindelse.');return;
 }
 let port;
 try{
  port=statsPort(args);
  const server=await startStatsServer({port});
  console.log(`Lokal LoL-statistik: http://127.0.0.1:${port}\nHUD-endpoint: /api/lol/player-stats\nBehold vinduet åbent, mens League og LHM kører. Ctrl+C stopper statistikservicen.\nController og grafik afvikles fortsat på VPS'en.`);
  const stop=()=>{server.close(()=>process.exit(0));server.closeAllConnections();};
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
 }catch(error){
  console.error(error.code==='EADDRINUSE'?`Port ${port} er optaget. Luk en tidligere statistikservice, eller vælg --port 3001 og ret feltet Lokal statistikserver i LHM.`:error.code==='EACCES'?`Kan ikke åbne den lokale port ${port}. Vælg en anden port med --port.`:error.message);
  process.exitCode=1;
 }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
