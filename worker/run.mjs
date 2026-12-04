import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
const origin=process.env.SHARK_SERVER||'http://127.0.0.1:3000';
const key=process.env.BRIDGE_TOKEN;if(!key)throw Error('BRIDGE_TOKEN mangler');
const headers={'Content-Type':'application/json',Authorization:`Bearer ${key}`};
const championMap=readFileSync(new URL('../extension/champions.js',import.meta.url),'utf8');
const extract=readFileSync(new URL('../extension/extract.js',import.meta.url),'utf8');
let browser,page,target='',stopped=false,failures=0,lastValid=0,blockedTarget='';
async function api(path,body){const r=await fetch(origin+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error('Server unavailable');return r.json();}
async function status(value){await api('/api/worker-status',{status:value}).catch(()=>{});}
async function close(){await browser?.close().catch(()=>{});browser=null;page=null;target='';}
async function cycle(){
 try{
  const config=await api('/api/bridge-config');
  if(!config.room){await status('idle');if(browser)await close();return;}
  if(!/^[\w-]{3,100}$/.test(config.room)||!Number.isInteger(config.game)||config.game<1||config.game>5)throw Error('Invalid configuration');
  const url=`https://drafter.lol/draft/${config.room}?game=${config.game}`;
  if(blockedTarget===url){await status('blocked');return;}
  if(!browser?.isConnected()){
   await close();await status('starting');
   browser=await chromium.launch({headless:true,chromiumSandbox:true});
   const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
   page=await context.newPage();
   await page.route('**/*',route=>{const r=route.request();if(r.isNavigationRequest()&&r.frame()===page.mainFrame()&&new URL(r.url()).hostname!=='drafter.lol')return route.abort();return route.continue();});
  }
  if(target!==url){await status('opening');const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});if(response&&[401,403,418,429].includes(response.status())){blockedTarget=url;await status('blocked');await close();return;}if(response&&!response.ok())throw Error('Draft unavailable');target=url;lastValid=Date.now();}
  const payload=await page.evaluate(`${championMap}\n${extract}\nextractDraft(document,location.href)`);
  if(payload){await api('/api/bridge',{...payload,provider:'worker'});lastValid=Date.now();failures=0;await status('connected');}
  else{await status('waiting');if(Date.now()-lastValid>60000){await page.reload({waitUntil:'domcontentloaded',timeout:30000});lastValid=Date.now();}}
 }catch{failures++;await status('retrying');await close();}
}
async function stop(){stopped=true;await close();process.exit(0);}process.on('SIGTERM',stop);process.on('SIGINT',stop);
while(!stopped){await cycle();await new Promise(r=>setTimeout(r,Math.min(30000,1000*Math.max(1,2**Math.min(failures,5)))));}
