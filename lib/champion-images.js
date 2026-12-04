import {readFileSync,mkdirSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
export function championImages({config,dir,fetcher=fetch}){
 const allowed=new Set(config.champions.map(c=>c.id)),pending=new Map();const folder=resolve(dir,'champions');mkdirSync(folder,{recursive:true});
 return async function image(id,kind){
  if(!allowed.has(id)||!['portrait','icon'].includes(kind))throw Object.assign(Error('Ukendt champion'),{status:404});
  const key=id+'-'+kind,file=resolve(folder,key);if(existsSync(file))return readFileSync(file);
  if(pending.has(key))return pending.get(key);
  const task=(async()=>{const url=kind==='portrait'?`https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${id}_0.jpg`:`https://ddragon.leagueoflegends.com/cdn/${config.version}/img/champion/${id}.png`;const r=await fetcher(url,{signal:AbortSignal.timeout(12000),redirect:'error'});if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))throw Error('Champion-billedet kunne ikke hentes');const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>2000000)throw Error('Billedet er for stort');writeFileSync(file+'.tmp',bytes);renameSync(file+'.tmp',file);return bytes;})();pending.set(key,task);try{return await task;}finally{pending.delete(key);}
 };
}
