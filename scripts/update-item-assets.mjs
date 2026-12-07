import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

// Maintainer-only refresh. Builds use the checked-in assets and never download
// icons on the observer PC. Pin the Data Dragon patch deliberately.
const patch='16.23.1',base=`https://ddragon.leagueoflegends.com/cdn/${patch}`;
const root=fileURLToPath(new URL('..',import.meta.url));
async function download(url,limit){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error(`Download failed: ${response.status} ${url}`);
 const chunks=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;if(size>limit)throw Error('Asset exceeds size limit');chunks.push(chunk);}
 return Buffer.concat(chunks);
}
const data=JSON.parse((await download(`${base}/data/en_US/item.json`,4*1024*1024)).toString());
if(data.version!==patch||!data.data)throw Error('Unexpected item catalog');
const catalog={},sprites=new Map();
for(const [id,item]of Object.entries(data.data)){
 const im=item.image;
 if(!/^[1-9]\d{0,8}$/.test(id)||typeof item.name!=='string'||item.name.length>150||!/^item\d+\.png$/.test(im?.sprite)||![im.x,im.y,im.w,im.h].every(Number.isSafeInteger)||im.x<0||im.y<0||im.w!==48||im.h!==48)throw Error('Invalid item descriptor: '+id);
 catalog[id]={name:item.name.trim()||'Item '+id,icon:'assets/items/'+im.sprite,x:im.x,y:im.y,width:im.w,height:im.h};
 sprites.set(im.sprite,null);
}
for(const name of sprites.keys()){
 const png=await download(`${base}/img/sprite/${name}`,2*1024*1024);
 if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Invalid PNG: '+name);
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
 for(const item of Object.values(catalog).filter(item=>item.icon.endsWith('/'+name)))if(item.x+48>width||item.y+48>height)throw Error('Item crop outside sprite: '+name);
 sprites.set(name,png);
}
const target=resolve(root,'lhm/hud/assets/items');mkdirSync(target,{recursive:true});
for(const [name,png]of sprites)writeFileSync(resolve(target,name),png);
writeFileSync(resolve(root,'lhm/hud/item-catalog.js'),`// Generated from Riot Data Dragon ${patch}; refresh with scripts/update-item-assets.mjs.\nexport const itemPatch=${JSON.stringify(patch)};\nexport const itemCatalog=Object.freeze(${JSON.stringify(catalog)});\n`);
const hashes=[...sprites].map(([name,png])=>`${name}  ${createHash('sha256').update(png).digest('hex')}`).join('\n');
writeFileSync(resolve(target,'NOTICE.md'),`# League of Legends item icons\n\nRiot Games Data Dragon ${patch}. Item names and artwork belong to Riot Games. This HUD is not endorsed by Riot Games.\n\nCatalog: ${base}/data/en_US/item.json\n\nSprites: ${base}/img/sprite/\n\nDocumentation: https://developer.riotgames.com/docs/lol#data-dragon_items\n\nBundled locally for broadcast; no external image requests during a match. Refresh with node scripts/update-item-assets.mjs.\n\nSHA256:\n\n\u0060\u0060\u0060text\n${hashes}\n\u0060\u0060\u0060\n`);
console.log(`Bundled ${Object.keys(catalog).length} item definitions and ${sprites.size} sprite sheets from Data Dragon ${patch}.`);
