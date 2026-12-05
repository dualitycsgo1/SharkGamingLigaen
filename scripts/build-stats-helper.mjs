import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
// Reuse the HUD's ZIP build dependency; the resulting helper has no dependencies.
const require=createRequire(new URL('../lhm/package.json',import.meta.url));
const {zipSync,unzipSync}=require('fflate');
export const statsPackageFiles=Object.freeze({
 'scripts/stats-server.mjs':'scripts/stats-server.mjs',
 'lib/local-stats-http.js':'lib/local-stats-http.js',
 'lib/local-access.js':'lib/local-access.js',
 'lib/live-client-stats.js':'lib/live-client-stats.js',
 'Start-statistik.cmd':'Start-statistik.cmd',
 'README.md':'stats-helper/README.md'
});

export function buildStatsHelper({sourceRoot=root,outputFile=resolve(root,'releases/SharkGamingLigaen-Statistik.zip')}={}){
 // Explicit allowlist: never traverse the workspace or include env, state,
 // credentials, the controller, or node_modules in the caster's package.
 const files=Object.fromEntries(Object.entries(statsPackageFiles).map(([name,source])=>[name,new Uint8Array(readFileSync(resolve(sourceRoot,source)))]));
 files['package.json']=new TextEncoder().encode(JSON.stringify({name:'shark-liga-statistik',version:'1.0.0',private:true,type:'module',engines:{node:'>=22.9.0'},scripts:{start:'node scripts/stats-server.mjs',stats:'node scripts/stats-server.mjs'}},null,2)+'\n');
 const zipped=zipSync(files,{level:9}),entries=unzipSync(zipped);
 if(Object.keys(entries).length!==7||Object.keys(files).some(name=>!entries[name]?.length))throw Error('Statistikpakken mangler en fil.');
 mkdirSync(dirname(outputFile),{recursive:true});writeFileSync(outputFile,zipped);
 return {outputFile,bytes:zipped.length,files:Object.keys(entries)};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const result=buildStatsHelper();
 console.log(`Built statistics ZIP: ${result.outputFile} (${result.bytes} bytes, ${result.files.length} files).`);
}
