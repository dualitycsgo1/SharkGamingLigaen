import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,unlinkSync,existsSync} from 'node:fs';
import {resolve,dirname,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {nodeRuntime,kitVersion,kitFolder,casterPackageFiles,readBoundedBody,verifyNodeArchive,loadNodeRuntime,collectCasterSources,createCasterKitArchive,buildCasterKit} from '../scripts/build-caster-kit.mjs';

const {zipSync,unzipSync}=createRequire(new URL('../lhm/package.json',import.meta.url))('fflate');
const bytes=text=>new TextEncoder().encode(text),hash=content=>createHash('sha256').update(content).digest('hex');
function fixture(t){
 const base=resolve(tmpdir()),root=mkdtempSync(resolve(base,'shark-caster-package-'));
 t.after(()=>{assert.ok(relative(base,root).startsWith('shark-caster-package-'));rmSync(root,{recursive:true,force:true});});
 const put=(name,content)=>{const path=resolve(root,name);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,content);};
 for(const source of Object.values(casterPackageFiles))put(source,'Fixture for '+source+'\n');
 put('docs/SharkGamingLigaen-Guide.pdf','%PDF-1.7\nFixture guide\n%%EOF\n');
 put('releases/SharkGamingLigaen-LoL-HUD.zip',zipSync({'hud.json':bytes(JSON.stringify({version:'1.3.2',game:'leagueoflegends'}))}));
 put('extension/manifest.json',JSON.stringify({manifest_version:3,background:{service_worker:'background.js'},action:{default_popup:'popup.html'},content_scripts:[{js:['champions.js','extract.js','content.js','control-link.js']}]}));
 return {root,put};
}
function runtimeFixture(extra={}){
 const prefix=`node-v${nodeRuntime.version}-${nodeRuntime.architecture}/`;
 const content={[prefix+'node.exe']:bytes('MZ portable executable fixture'),[prefix+'LICENSE']:bytes('Complete license fixture'),[prefix+'README.md']:bytes('Official readme fixture'),[prefix+'node_modules/npm/private.js']:bytes('DO NOT SHIP NPM'),...extra};
 const archive=zipSync(content),runtime=verifyNodeArchive(archive,hash(archive));
 return {archive,runtime};
}

test('Caster ZIP contains exactly the launcher, HUD, bridge, helper, PDF and portable-runtime allowlist',t=>{
 const {root,put}=fixture(t);
 for(const name of ['.env','.data/auth-users.json','.state/settings.json','node_modules/private.js','public/control.js','Start-Shark.bat','Start-statistik.cmd','package.json','caster-kit/secret.txt','extension/secret.json'])put(name,'PRIVATE-WORKSPACE-CONTENT');
 const sources=collectCasterSources(root),{runtime}=runtimeFixture(),result=createCasterKitArchive({sources,runtime});
 const entries=unzipSync(result.zipped),expected=[...Object.keys(casterPackageFiles),'runtime/node.exe','runtime/LICENSE','runtime/README.md','package.json','BUILD-INFO.json'].map(name=>kitFolder+'/'+name).sort();
 assert.deepEqual(Object.keys(entries).sort(),expected);
 assert.ok(Object.values(entries).every(content=>!Buffer.from(content).includes('PRIVATE-WORKSPACE-CONTENT')));
 const metadata=JSON.parse(Buffer.from(entries[kitFolder+'/package.json']).toString());
 assert.equal(metadata.type,'module');assert.equal(metadata.version,kitVersion);assert.equal(metadata.dependencies,undefined);assert.equal(metadata.devDependencies,undefined);
 assert.ok(Buffer.from(entries[kitFolder+'/Guide.pdf']).toString().startsWith('%PDF-'));
 assert.deepEqual(entries[kitFolder+'/HUD/SharkGamingLigaen-LoL-HUD.zip'],sources.files['HUD/SharkGamingLigaen-LoL-HUD.zip']);
 assert.equal(Object.keys(entries).some(name=>name.includes('node_modules')||name.includes('Start-Shark')),false);
});

test('Manifest checksums identify every payload and the final ZIP, with a reproducible file order',t=>{
 const {root}=fixture(t),sources=collectCasterSources(root),{runtime}=runtimeFixture();
 const first=createCasterKitArchive({sources,runtime}),second=createCasterKitArchive({sources,runtime}),entries=unzipSync(first.zipped);
 assert.equal(first.sha256,hash(first.zipped));assert.equal(first.sha256,second.sha256);assert.equal(first.bytes,first.zipped.length);
 assert.equal(first.manifest.hudVersion,'1.3.2');assert.equal(first.manifest.platform,'win32');assert.equal(first.manifest.architecture,'x64');assert.equal(first.manifest.node.sha256,nodeRuntime.sha256);
 for(const [name,info]of Object.entries(first.manifest.files)){const content=entries[kitFolder+'/'+name];assert.equal(info.bytes,content.length);assert.equal(info.sha256,hash(content),name);}
 assert.equal(Object.keys(first.manifest.files).length,Object.keys(entries).length-1);
 assert.deepEqual(JSON.parse(Buffer.from(entries[kitFolder+'/BUILD-INFO.json']).toString()),first.manifest);
});

test('Runtime digest is pinned and a mismatch is rejected before ZIP parsing, without unverified fallback',()=>{
 assert.match(nodeRuntime.sha256,/^[a-f0-9]{64}$/);assert.equal(nodeRuntime.url,'https://nodejs.org/dist/v24.23.0/node-v24.23.0-win-x64.zip');
 assert.throws(()=>verifyNodeArchive(bytes('not even a zip')),/SHA256/);
 const {archive}=runtimeFixture();assert.throws(()=>verifyNodeArchive(archive),/SHA256/);
 const damaged=archive.slice();damaged[0]^=1;assert.throws(()=>verifyNodeArchive(damaged,hash(archive)),/SHA256/);
});

test('Verified runtime extraction includes only node.exe and its two official documentation files',()=>{
 const {runtime}=runtimeFixture();assert.deepEqual(Object.keys(runtime).sort(),['runtime/LICENSE','runtime/README.md','runtime/node.exe']);
 const prefix=`node-v${nodeRuntime.version}-${nodeRuntime.architecture}/`;
 const missing=zipSync({[prefix+'node.exe']:bytes('MZ executable'),[prefix+'README.md']:bytes('readme')});
 assert.throws(()=>verifyNodeArchive(missing,hash(missing)),/mangler LICENSE/);
 const notExe=zipSync({[prefix+'node.exe']:bytes('shell script'),[prefix+'README.md']:bytes('readme'),[prefix+'LICENSE']:bytes('license')});
 assert.throws(()=>verifyNodeArchive(notExe,hash(notExe)),/Windows-binærfil/);
});

test('Download limits reject declared and streaming oversize bodies, HTTP errors and empty responses',async()=>{
 await assert.rejects(readBoundedBody(new Response('tiny',{headers:{'content-length':'1000'}}),10),/for stor/);
 let cancelled=false;
 const stream=new ReadableStream({start(controller){controller.enqueue(bytes('01234567890'));},cancel(){cancelled=true;}});
 await assert.rejects(readBoundedBody(new Response(stream),10),/for stor/);assert.equal(cancelled,true);
 await assert.rejects(readBoundedBody(new Response('error',{status:503})),/HTTP 503/);
 await assert.rejects(readBoundedBody(new Response('')),/tom/);
 assert.equal((await readBoundedBody(new Response('verified bytes'),100)).toString(),'verified bytes');
});

test('The runtime download uses only the pinned URL, blocks redirects and does not cache a wrong digest',async t=>{
 const {root}=fixture(t),cacheDir=resolve(root,'cache');let calls=0;
 await assert.rejects(loadNodeRuntime({cacheDir,fetcher:async(url,options)=>{
  calls++;assert.equal(url,nodeRuntime.url);assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);return new Response('untrusted runtime');
 }}),/SHA256/);
 assert.equal(calls,1);assert.equal(existsSync(resolve(cacheDir,nodeRuntime.archive)),false);
});

test('A corrupt cached runtime fails closed without downloading or using another executable',async t=>{
 const {root,put}=fixture(t),cacheDir=resolve(root,'cache');put('cache/'+nodeRuntime.archive,'corrupt cache');
 await assert.rejects(loadNodeRuntime({cacheDir,fetcher:()=>assert.fail('Must not silently replace unverified cache')}),/SHA256/);
 assert.equal(readFileSync(resolve(cacheDir,nodeRuntime.archive),'utf8'),'corrupt cache');
});

test('Missing release inputs fail before download and preserve any previously built release',async t=>{
 const {root,put}=fixture(t),outputFile=resolve(root,'existing.zip');put('existing.zip','existing release');unlinkSync(resolve(root,'caster-kit/02-Start-kamp.cmd'));
 await assert.rejects(buildCasterKit({sourceRoot:root,outputFile,fetcher:()=>assert.fail('No download before preflight')}),error=>error.code==='ENOENT');
 assert.equal(readFileSync(outputFile,'utf8'),'existing release');
});

test('An HTML response saved as the guide, a nested HUD manifest or a missing extension reference cannot ship',t=>{
 const {root,put}=fixture(t);
 put('docs/SharkGamingLigaen-Guide.pdf','<html>Login required</html>');assert.throws(()=>collectCasterSources(root),/ikke en PDF/);
 put('docs/SharkGamingLigaen-Guide.pdf','%PDF-1.7\nfixture');
 put('releases/SharkGamingLigaen-LoL-HUD.zip',zipSync({'nested/hud.json':bytes('{}')}));assert.throws(()=>collectCasterSources(root),/hud.json i roden/);
 put('releases/SharkGamingLigaen-LoL-HUD.zip',zipSync({'hud.json':bytes(JSON.stringify({game:'leagueoflegends',version:'1.3.2'}))}));
 put('extension/manifest.json',JSON.stringify({manifest_version:3,background:{service_worker:'missing.js'},action:{default_popup:'popup.html'},content_scripts:[]}));
 assert.throws(()=>collectCasterSources(root),/manifest-filreference/);
});
