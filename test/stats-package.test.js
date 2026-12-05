import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync,unlinkSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,resolve,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {buildStatsHelper,statsPackageFiles} from '../scripts/build-stats-helper.mjs';

const {unzipSync}=createRequire(new URL('../lhm/package.json',import.meta.url))('fflate');
function fixture(t){
 const base=resolve(tmpdir()),root=mkdtempSync(resolve(base,'shark-stats-package-'));
 t.after(()=>{assert.ok(relative(base,root).startsWith('shark-stats-package-'));rmSync(root,{recursive:true,force:true});});
 const put=(name,content)=>{const file=resolve(root,name);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,content);};
 for(const source of Object.values(statsPackageFiles))put(source,`Fixture for ${source}\n`);
 return {root,put};
}

test('Statistics ZIP includes only the approved helper files and standalone metadata, never workspace secrets or dependencies',t=>{
 const {root,put}=fixture(t),outputFile=resolve(root,'out/helper.zip');
 for(const name of ['.env','.data/auth.json','node_modules/private.js','server.js','public/control.js','package.json'])put(name,'PRIVATE-WORKSPACE-CONTENT');
 const result=buildStatsHelper({sourceRoot:root,outputFile});
 const entries=unzipSync(readFileSync(outputFile));
 assert.deepEqual(Object.keys(entries).sort(),[...Object.keys(statsPackageFiles),'package.json'].sort());
 for(const [name,source]of Object.entries(statsPackageFiles))assert.equal(Buffer.from(entries[name]).toString(),readFileSync(resolve(root,source),'utf8'));
 const metadata=JSON.parse(Buffer.from(entries['package.json']).toString());
 assert.equal(metadata.type,'module');assert.equal(metadata.engines.node,'>=22.9.0');assert.equal(metadata.scripts.start,'node scripts/stats-server.mjs');assert.equal(metadata.dependencies,undefined);assert.equal(metadata.devDependencies,undefined);
 assert.ok(Object.values(entries).every(content=>!Buffer.from(content).includes('PRIVATE-WORKSPACE-CONTENT')));assert.equal(result.files.length,7);assert.ok(result.bytes>0);
});

test('Missing helper sources fail before producing an incomplete release',t=>{
 const {root}=fixture(t),outputFile=resolve(root,'out/helper.zip');
 unlinkSync(resolve(root,'lib/live-client-stats.js'));
 assert.throws(()=>buildStatsHelper({sourceRoot:root,outputFile}),error=>error.code==='ENOENT');assert.equal(existsSync(outputFile),false);
});
