import {randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync,writeFileSync,renameSync,chmodSync,existsSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';

const scrypt=promisify(scryptCallback),N=32768,r=8,p=3;
const hashPattern=/^scrypt\$32768\$8\$3\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/;
export const SESSION_TTL_MS=12*60*60*1000;
const COOKIE='shark_session',roles=new Set(['admin','producer']);
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const name=value=>typeof value==='string'&&/^[a-zA-Z0-9._-]{1,64}$/.test(value.trim())?value.trim().toLowerCase():null;
export function writePrivateJSON(file,value){
 mkdirSync(resolve(file,'..'),{recursive:true});
 const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';
 writeFileSync(temp,JSON.stringify(value),{mode:0o600,flag:'wx'});chmodSync(temp,0o600);renameSync(temp,file);chmodSync(file,0o600);
}
export async function hashPassword(password){
 if(typeof password!=='string'||password.length<12||password.length>256)throw fail('Adgangskoden skal være mellem 12 og 256 tegn.');
 const salt=randomBytes(16),hash=await scrypt(password,salt,64,{N,r,p,maxmem:64*1024*1024});
 return `scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}
export async function verifyPassword(password,passwordHash){
 const match=typeof passwordHash==='string'?hashPattern.exec(passwordHash):null;
 if(!match||typeof password!=='string'||password.length>256)return false;
 const actual=await scrypt(password,Buffer.from(match[1],'base64url'),64,{N,r,p,maxmem:64*1024*1024});
 return timingSafeEqual(actual,Buffer.from(match[2],'base64url'));
}
function validateUsers(value){
 if(value?.schema!==1||!Array.isArray(value.users)||value.users.length>100)throw Error('Ugyldig login-konfiguration.');
 const users=value.users.map(user=>{
  const username=name(user.username);
  if(!username||username!==user.username||!roles.has(user.role)||!hashPattern.test(user.passwordHash)||!Number.isSafeInteger(user.version)||user.version<1)throw Error('Ugyldig login-bruger.');
  return {username,role:user.role,passwordHash:user.passwordHash,version:user.version};
 });
 if(new Set(users.map(user=>user.username)).size!==users.length)throw Error('Duplikerede login-brugere.');
 if(users.length&&!users.some(user=>user.role==='admin'))throw Error('Mindst én administrator er påkrævet.');
 return users;
}
// Used by a private bootstrap script, never by an unauthenticated HTTP route.
export function bootstrapAuthUsers({dir,users}){
 const file=resolve(dir,'auth-users.json');
 if(existsSync(file))throw Error('Login-brugere er allerede oprettet.');
 const normalized=validateUsers({schema:1,users:users.map(user=>({...user,username:name(user.username),version:1}))});
 if(!normalized.length)throw Error('Opret mindst én administrator.');
 writePrivateJSON(file,{schema:1,users:normalized});
}
export async function createAuthService({dir,controlToken='',secureCookie=false,publicOrigin='',now=Date.now,sessionTtlMs=SESSION_TTL_MS}={}){
 const file=resolve(dir,'auth-users.json');
 let users=existsSync(file)?validateUsers(JSON.parse(readFileSync(file,'utf8'))):[];
 const sessions=new Map(),attempts=new Map();let verifying=0;
 const dummy=await hashPassword(randomBytes(32).toString('base64url'));
 const origin=publicOrigin?new URL(publicOrigin).origin:'';
 const publicUser=user=>({username:user.username,role:user.role});
 const cookieValue=req=>{
  const values=String(req.headers.cookie||'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(COOKIE+'='));
  if(values.length!==1)return null;const token=values[0].slice(COOKIE.length+1);
  return /^[A-Za-z0-9_-]{43}$/.test(token)?createHash('sha256').update(token).digest('hex'):null;
 };
 function revoke(id){const session=sessions.get(id);if(!session)return;clearTimeout(session.timer);sessions.delete(id);for(const close of session.clients){try{close();}catch{}}session.clients.clear();}
 function revokeUser(username){for(const [id,session]of sessions)if(session.username===username)revoke(id);}
 function session(req){
  const id=cookieValue(req),value=id&&sessions.get(id);if(!value)return null;
  const user=users.find(user=>user.username===value.username);
  if(!user||user.version!==value.version||value.expiresAt<=now()){revoke(id);return null;}
  return {user:publicUser(user),csrfToken:value.csrfToken,sessionId:id,expiresAt:value.expiresAt,bearer:false};
 }
 function identify(req){
  if(req.headers.authorization!==undefined)return controlToken&&same(req.headers.authorization,`Bearer ${controlToken}`)?{user:{username:'control-token',role:'admin'},bearer:true,sessionId:null,csrfToken:null}:null;
  return session(req);
 }
 function sameOrigin(req,{required=true}={}){
  const expected=origin||`${req.socket?.encrypted?'https':'http'}://${req.headers.host}`;
  if(req.headers['sec-fetch-site']==='cross-site')throw fail('Ukendt origin',403);
  if(!req.headers.origin){if(required)throw fail('Origin mangler',403);return;}
  let actual;try{actual=new URL(req.headers.origin).origin;}catch{throw fail('Ukendt origin',403);}
  if(actual!==expected)throw fail('Ukendt origin',403);
 }
 function authorize(req,{admin=false,mutation=false}={}){
  const principal=identify(req);if(!principal)throw fail('Log ind for at fortsætte.',401);
  if(admin&&principal.user.role!=='admin')throw fail('Kun administratoren har adgang.',403);
  if(mutation){sameOrigin(req,{required:!principal.bearer});if(!principal.bearer&&!same(req.headers['x-csrf-token'],principal.csrfToken))throw fail('Ugyldig CSRF-kode. Genindlæs siden.',403);}
  return principal;
 }
 const cookie=(res,value,maxAge)=>res.setHeader('Set-Cookie',`${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureCookie?'; Secure':''}`);
 const rate=req=>{
  const time=now(),key=req.socket?.remoteAddress||'unknown';
  for(const [id,item]of attempts)if(item.resetAt<=time)attempts.delete(id);
  if(!attempts.has(key)&&attempts.size>=2048)throw fail('For mange loginforsøg. Prøv senere.',429);
  const item=attempts.get(key)||{count:0,resetAt:time+15*60*1000};
  if(item.count>=8||verifying>=2)throw fail('For mange loginforsøg. Prøv senere.',429);
  item.count++;attempts.set(key,item);return key;
 };
 function persist(next){validateUsers({schema:1,users:next});writePrivateJSON(file,{schema:1,users:next});users=next;}
 return {
  identify,authorize,sameOrigin,
  listUsers:()=>users.map(publicUser),
  configured:()=>users.some(user=>user.role==='admin'),
  async login(req,res,input){
   sameOrigin(req);if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw fail('Login kræver JSON.',415);
   const key=rate(req),username=name(input?.username),user=users.find(user=>user.username===username);
   const password=typeof input?.password==='string'&&input.password.length<=256?input.password:'';
   verifying++;let valid;try{valid=await verifyPassword(password,user?.passwordHash||dummy);}finally{verifying--;}
   if(!user||!valid)throw fail('Forkert brugernavn eller adgangskode.',401);
   // A concurrent role/password edit must invalidate a login checked against old data.
   if(users.find(candidate=>candidate.username===user.username)?.version!==user.version)throw fail('Prøv at logge ind igen.',401);
   attempts.delete(key);const old=cookieValue(req);if(old)revoke(old);
   const owned=[...sessions].filter(([,value])=>value.username===user.username);if(owned.length>=8)revoke(owned[0][0]);
   if(sessions.size>=1024)revoke(sessions.keys().next().value);
   const token=randomBytes(32).toString('base64url'),id=createHash('sha256').update(token).digest('hex'),expiresAt=now()+sessionTtlMs,csrfToken=randomBytes(32).toString('base64url');
   const value={username:user.username,version:user.version,expiresAt,csrfToken,clients:new Set()};
   value.timer=setTimeout(()=>revoke(id),sessionTtlMs);value.timer.unref();sessions.set(id,value);cookie(res,token,Math.floor(sessionTtlMs/1000));
   return {authenticated:true,user:publicUser(user),csrfToken};
  },
  info(req){const principal=identify(req);return principal?{authenticated:true,user:principal.user,csrfToken:principal.csrfToken}:{authenticated:false,user:null};},
  logout(req,res){const principal=authorize(req,{mutation:true});if(principal.sessionId)revoke(principal.sessionId);cookie(res,'',0);return {authenticated:false,user:null};},
  track(principal,close){if(!principal?.sessionId)return()=>{};const value=sessions.get(principal.sessionId);if(!value){close();return()=>{};}value.clients.add(close);return()=>value.clients.delete(close);},
  async upsert(input){
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['username','role','password'].includes(key)))throw fail('Ugyldige brugerfelter.');
   const username=name(input.username);if(!username||!roles.has(input.role))throw fail('Ugyldigt brugernavn eller rolle.');
   const old=users.find(user=>user.username===username);if(!old&&users.length>=100)throw fail('Der kan højst være 100 brugere.');
   const passwordHash=input.password===undefined&&old?old.passwordHash:await hashPassword(input.password);
   const current=users.find(user=>user.username===username);
   if((old?.version)!==(current?.version))throw fail('Brugeren blev ændret. Prøv igen.',409);
   const user={username,role:input.role,passwordHash,version:(old?.version||0)+1};
   const next=old?users.map(value=>value.username===username?user:value):[...users,user];
   if(!next.some(user=>user.role==='admin'))throw fail('Den sidste administrator kan ikke fjernes.');
   persist(next);revokeUser(username);return users.map(publicUser);
  },
  remove(username){username=name(username);if(!username||!users.some(user=>user.username===username))throw fail('Brugeren findes ikke.',404);const next=users.filter(user=>user.username!==username);if(!next.some(user=>user.role==='admin'))throw fail('Den sidste administrator kan ikke fjernes.');persist(next);revokeUser(username);return users.map(publicUser);},
  close(){for(const id of sessions.keys())revoke(id);}
 };
}
