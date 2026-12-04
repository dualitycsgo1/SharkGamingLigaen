import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
function run(cmd,args,env=process.env){const r=spawnSync(cmd,args,{cwd:root,env,stdio:'inherit',shell:process.platform==='win32'});if(r.status!==0)process.exit(r.status||1);}
run(process.platform==='win32'?'npm.cmd':'npm',['ci','--prefix','worker','--ignore-scripts']);
run(process.execPath,['worker/node_modules/playwright/cli.js','install',...(process.argv.includes('--with-deps')?['--with-deps']:[]),'chromium'],{...process.env,PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH||resolve(root,'.data/browsers')});
console.log('Server-bridge er installeret. Start eller genstart med npm start.');
