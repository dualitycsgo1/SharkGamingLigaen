import {readFileSync,writeFileSync,mkdirSync,renameSync,unlinkSync,existsSync,lstatSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {statsPackageFiles} from './build-stats-helper.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const {zipSync,unzipSync}=createRequire(new URL('../lhm/package.json',import.meta.url))('fflate');
export const kitVersion='1.2.0';
export const kitFolder='SharkGamingLigaen-Casterpakke';
export const nodeRuntime=Object.freeze({
 version:'24.23.0',architecture:'win-x64',
 url:'https://nodejs.org/dist/v24.23.0/node-v24.23.0-win-x64.zip',
 archive:'node-v24.23.0-win-x64.zip',
 sha256:'7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772'
});
const MAX_ARCHIVE_BYTES=80*1024*1024,MAX_RUNTIME_FILE_BYTES=128*1024*1024;
const runtimeNames=['node.exe','LICENSE','README.md'];
const launchers=['01-Foerste-gang.cmd','02-Start-kamp.cmd','03-Aabn-controller.cmd','04-Stop-statistik.cmd','launcher.ps1','START-HER.html'];
const extensionFiles=['manifest.json','background.js','champions.js','content.js','control-link.js','extract.js','popup.html','popup.js'];
export const casterPackageFiles=Object.freeze({
 ...Object.fromEntries(launchers.map(name=>[name,'caster-kit/'+name])),
 'Guide.pdf':'docs/SharkGamingLigaen-Guide.pdf',
 'HUD/SharkGamingLigaen-LoL-HUD.zip':'releases/SharkGamingLigaen-LoL-HUD.zip',
 ...Object.fromEntries(extensionFiles.map(name=>['Chrome-bridge/'+name,'extension/'+name])),
 ...Object.fromEntries(Object.entries(statsPackageFiles).filter(([name])=>!['Start-statistik.cmd','README.md'].includes(name)))
});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=value=>new TextEncoder().encode(JSON.stringify(value,null,2)+'\n');

export async function readBoundedBody(response,maxBytes=MAX_ARCHIVE_BYTES){
 if(!response.ok){await response.body?.cancel();throw Error('Node-download fejlede: HTTP '+response.status);}
 const length=Number(response.headers.get('content-length'));
 if(Number.isFinite(length)&&length>maxBytes){await response.body?.cancel();throw Error('Node-download er for stor.');}
 if(!response.body)throw Error('Node-download mangler indhold.');
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   total+=value.byteLength;
   if(total>maxBytes)throw Error('Node-download er for stor.');
   chunks.push(value);
  }
 }catch(error){await reader.cancel().catch(()=>{});throw error;}
 finally{reader.releaseLock();}
 if(!total)throw Error('Node-download er tom.');
 return Buffer.concat(chunks,total);
}

// The build always supplies the pinned digest above. An explicit digest lets
// unit tests verify small, offline fixtures with exactly the same validation.
export function verifyNodeArchive(bytes,expectedSha256=nodeRuntime.sha256){
 if(!bytes?.byteLength||bytes.byteLength>MAX_ARCHIVE_BYTES)throw Error('Node-arkivet har ugyldig størrelse.');
 if(hash(bytes)!==expectedSha256)throw Error('Node SHA256 stemmer ikke. Den ubekræftede runtime bruges ikke.');
 const prefix=`node-v${nodeRuntime.version}-${nodeRuntime.architecture}/`,wanted=new Set(runtimeNames.map(name=>prefix+name));
 const entries=unzipSync(bytes,{filter:file=>{
  if(!wanted.has(file.name))return false;
  if(file.originalSize<=0||file.originalSize>MAX_RUNTIME_FILE_BYTES)throw Error('Node-runtimefilen har ugyldig størrelse.');
  return true;
 }});
 const files={};
 for(const name of runtimeNames){
  const content=entries[prefix+name];
  if(!content?.length)throw Error('Node-arkivet mangler '+name);
  files['runtime/'+name]=content;
 }
 if(files['runtime/node.exe'][0]!==0x4d||files['runtime/node.exe'][1]!==0x5a)throw Error('Node-runtime er ikke en Windows-binærfil.');
 return files;
}

export async function loadNodeRuntime({cacheDir=resolve(root,'tmp/cache'),fetcher=fetch}={}){
 const cache=resolve(cacheDir,nodeRuntime.archive);
 if(existsSync(cache)){
  if(!lstatSync(cache).isFile()||lstatSync(cache).size>MAX_ARCHIVE_BYTES)throw Error('Node-cache har ugyldig størrelse eller filtype.');
  return verifyNodeArchive(readFileSync(cache));
 }
 const response=await fetcher(nodeRuntime.url,{redirect:'error',signal:AbortSignal.timeout(60000)});
 const bytes=await readBoundedBody(response),runtime=verifyNodeArchive(bytes);
 mkdirSync(cacheDir,{recursive:true});
 const pending=resolve(cacheDir,nodeRuntime.archive+'.'+randomUUID()+'.partial');
 try{writeFileSync(pending,bytes,{flag:'wx'});renameSync(pending,cache);}
 finally{if(existsSync(pending))unlinkSync(pending);}
 return runtime;
}

export function collectCasterSources(sourceRoot=root){
 const files={};
 for(const [name,source]of Object.entries(casterPackageFiles)){
  const path=resolve(sourceRoot,source);
  if(!lstatSync(path).isFile())throw Error('Pakkekilden skal være en almindelig fil: '+source);
  const content=new Uint8Array(readFileSync(path));if(!content.length)throw Error('Tom pakkekilde: '+source);
  files[name]=content;
 }
 if(Buffer.from(files['Guide.pdf'].subarray(0,5)).toString()!=='%PDF-')throw Error('Guide.pdf er ikke en PDF-fil.');
 const hud=unzipSync(files['HUD/SharkGamingLigaen-LoL-HUD.zip'],{filter:file=>{
  if(file.name!=='hud.json')return false;
  if(file.originalSize>65536)throw Error('HUD-manifest er for stort.');return true;
 }});
 if(!hud['hud.json'])throw Error('HUD-ZIP mangler hud.json i roden.');
 const definition=JSON.parse(new TextDecoder().decode(hud['hud.json']));
 if(definition.game!=='leagueoflegends'||!/^\d+\.\d+\.\d+$/.test(definition.version))throw Error('HUD-ZIP har ugyldigt manifest.');
 const extension=JSON.parse(new TextDecoder().decode(files['Chrome-bridge/manifest.json']));
 const referenced=[extension.background?.service_worker,extension.action?.default_popup,...(extension.content_scripts||[]).flatMap(script=>script.js||[])];
 if(extension.manifest_version!==3||referenced.some(name=>typeof name!=='string'||!Object.hasOwn(files,'Chrome-bridge/'+name)))throw Error('Chrome-bridgen mangler en manifest-filreference.');
 return {files,hudVersion:definition.version};
}

// Assembly has no network or filesystem writes, so archive contents can be
// tested on Linux without downloading or executing the Windows runtime.
export function createCasterKitArchive({sources,runtime}){
 const files={...sources.files};
 for(const name of runtimeNames){const path='runtime/'+name;if(!runtime[path]?.length)throw Error('Runtime mangler '+name);files[path]=runtime[path];}
 files['package.json']=json({name:'shark-liga-casterpakke',version:kitVersion,private:true,type:'module',engines:{node:'>=22.9.0'}});
 const checksums=Object.fromEntries(Object.keys(files).sort().map(name=>[name,{bytes:files[name].length,sha256:hash(files[name])}]));
 const manifest={kitVersion,hudVersion:sources.hudVersion,platform:'win32',architecture:'x64',node:{...nodeRuntime},files:checksums};
 // The manifest covers every payload file; it cannot contain its own checksum.
 files['BUILD-INFO.json']=json(manifest);
 const entries=Object.fromEntries(Object.keys(files).sort().map(name=>[kitFolder+'/'+name,files[name]]));
 const zipped=zipSync(entries,{level:9,mtime:new Date(2026,0,1,0,0,0)});
 return {zipped,manifest,sha256:hash(zipped),bytes:zipped.length};
}

export async function buildCasterKit({sourceRoot=root,outputFile=resolve(root,'releases/SharkGamingLigaen-Casterpakke-Windows.zip'),cacheDir=resolve(root,'tmp/cache'),fetcher=fetch}={}){
 // Validate all release inputs before downloading or touching an existing asset.
 const sources=collectCasterSources(sourceRoot),runtime=await loadNodeRuntime({cacheDir,fetcher});
 const result=createCasterKitArchive({sources,runtime});
 mkdirSync(dirname(outputFile),{recursive:true});
 const pending=outputFile+'.'+randomUUID()+'.partial';
 try{writeFileSync(pending,result.zipped,{flag:'wx'});renameSync(pending,outputFile);}
 finally{if(existsSync(pending))unlinkSync(pending);}
 return {outputFile,bytes:result.bytes,sha256:result.sha256,manifest:result.manifest};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const result=await buildCasterKit();
 console.log(`Built caster kit: ${result.outputFile} (${result.bytes} bytes).\nSHA256: ${result.sha256}\nHUD ${result.manifest.hudVersion}; portable Node ${nodeRuntime.version} ${nodeRuntime.architecture}.`);
}
