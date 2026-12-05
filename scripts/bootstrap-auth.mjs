import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bootstrapAuthUsers,hashPassword} from '../lib/auth.js';

// Read credentials only from stdin, never command-line arguments or a tracked file.
async function main(){
 if(process.stdin.isTTY)throw Error('Send et JSON-array med brugere via standard input.');
 process.stdin.setEncoding('utf8');
 let source='';
 for await(const chunk of process.stdin){source+=chunk;if(Buffer.byteLength(source)>65536)throw Error('Input er for stort.');}
 let input;
 try{input=JSON.parse(source.replace(/^\uFEFF/,''));}catch{throw Error('Input skal være et JSON-array med username, role og password.');}
 if(!Array.isArray(input)||!input.length||input.length>100)throw Error('Angiv mellem 1 og 100 brugere.');
 const users=[];
 for(const user of input){
  if(!user||typeof user!=='object'||Array.isArray(user)||Object.keys(user).some(key=>!['username','role','password'].includes(key)))throw Error('Ugyldige brugerfelter.');
  users.push({username:user.username,role:user.role,passwordHash:await hashPassword(user.password)});
 }
 const dir=resolve(process.env.DATA_DIR||fileURLToPath(new URL('../.data',import.meta.url)));
 bootstrapAuthUsers({dir,users});
 console.log('Login-brugere oprettet. Adgangskoderne er kun gemt som saltede hashes.');
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
