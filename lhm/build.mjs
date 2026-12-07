import {build} from 'esbuild';
import {zipSync,unzipSync} from 'fflate';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,copyFileSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,relative} from 'node:path';
const root=fileURLToPath(new URL('.',import.meta.url)),out=resolve(root,'build');
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
await build({entryPoints:[resolve(root,'hud/main.js')],bundle:true,minify:true,platform:'browser',target:'chrome100',outfile:resolve(out,'hud.js'),legalComments:'eof'});
for(const name of ['index.html','hud.json','panel.json','keybinds.json','hud.css','broadcast.css','scoreboard.css','player-panels.css','partners.css','objective-timers.css'])copyFileSync(resolve(root,'hud',name),resolve(out,name));
mkdirSync(resolve(out,'assets/roles'),{recursive:true});
for(const [source,target]of [['liga-white.svg','assets/liga-white.svg'],['Shark-Gaming-Logo-600px.png','assets/shark.png'],['Shark-Gaming-Logo-300px.png','thumb.png'],['shark-cvi-clean.png','assets/background.png']])copyFileSync(resolve(root,'../public/assets',source),resolve(out,target));
for(const name of readdirSync(resolve(root,'../public/assets/roles')))copyFileSync(resolve(root,'../public/assets/roles',name),resolve(out,'assets/roles',name));
for(const group of ['objectives','spells','partners','items']){
 mkdirSync(resolve(out,'assets',group),{recursive:true});
 for(const name of readdirSync(resolve(root,'hud/assets',group)))copyFileSync(resolve(root,'hud/assets',group,name),resolve(out,'assets',group,name));
}
copyFileSync(resolve(root,'NOTICE.md'),resolve(out,'NOTICE.md'));
mkdirSync(resolve(out,'licenses'),{recursive:true});
copyFileSync(resolve(root,'vendor/parseuri-compat/LICENSE'),resolve(out,'licenses/parseuri-compat.txt'));
copyFileSync(resolve(root,'README.md'),resolve(out,'README.md'));
const files={};function collect(dir){for(const name of readdirSync(dir,{withFileTypes:true})){const path=resolve(dir,name.name);if(name.isDirectory())collect(path);else files[relative(out,path).replaceAll('\\','/')]=new Uint8Array(readFileSync(path));}}collect(out);
const zipped=zipSync(files,{level:9}),entries=unzipSync(zipped);
for(const required of ['index.html','hud.json','panel.json','keybinds.json','thumb.png','hud.js','hud.css'])if(!entries[required])throw Error('Missing ZIP entry '+required);
const release=resolve(root,'../releases');mkdirSync(release,{recursive:true});writeFileSync(resolve(release,'SharkGamingLigaen-LoL-HUD.zip'),zipped);
console.log(`Built LHM ZIP: ${zipped.length} bytes, ${Object.keys(entries).length} files; manifest at ZIP root.`);
