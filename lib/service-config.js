import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {writePrivateJSON} from './auth.js';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
export function createServiceConfig({dir,env=process.env}={}){
 const file=resolve(dir,'service-config.json');
 let saved=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{schema:1};
 if(!object(saved)||saved.schema!==1)throw Error('Ugyldig service-konfiguration.');
 const get=()=>({googleSheetsApiKey:saved.googleSheetsApiKey??env.GOOGLE_SHEETS_API_KEY??'',bridgeToken:saved.bridgeToken??env.BRIDGE_TOKEN??'',workerEnabled:saved.workerEnabled??(env.DRAFT_WORKER_ENABLED!=='false')});
 const persist=next=>{writePrivateJSON(file,next);saved=next;};
 if(!get().bridgeToken)persist({...saved,bridgeToken:randomBytes(32).toString('hex')});
 return {
  get,
  updateAdmin(input){
   if(!object(input)||Object.keys(input).some(key=>key!=='googleSheetsApiKey')||typeof input.googleSheetsApiKey!=='string'||input.googleSheetsApiKey.length>512||/[\r\n\0]/.test(input.googleSheetsApiKey))throw Error('Ugyldige service-indstillinger.');
   persist({...saved,googleSheetsApiKey:input.googleSheetsApiKey.trim()});
  },
  updateBridge(input){
   if(!object(input)||!Object.keys(input).length||Object.keys(input).some(key=>!['workerEnabled','rotateKey'].includes(key)))throw Error('Ugyldige bridge-indstillinger.');
   if(Object.hasOwn(input,'workerEnabled')&&typeof input.workerEnabled!=='boolean'||Object.hasOwn(input,'rotateKey')&&input.rotateKey!==true)throw Error('Ugyldige bridge-indstillinger.');
   const next={...saved};if(Object.hasOwn(input,'workerEnabled'))next.workerEnabled=input.workerEnabled;if(input.rotateKey)next.bridgeToken=randomBytes(32).toString('hex');persist(next);
  }
 };
}
