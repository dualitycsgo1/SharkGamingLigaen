export function safeReturnPath(value){
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u0020]/.test(value))return '/';
 try{
  const url=new URL(value,'https://control.invalid');
  if(url.origin!=='https://control.invalid')return '/';
  return url.pathname==='/lhm.html'?'/lhm.html':'/';
 }catch{return '/';}
}

export function createSessionClient({fetcher=globalThis.fetch,location=globalThis.location,onUnauthorized=()=>{}}={}){
 let session=null,redirecting=false,epoch=0;
 const redirect=()=>{
  epoch++;session=null;if(redirecting)return;
  redirecting=true;onUnauthorized();location?.replace('/login?next='+encodeURIComponent(safeReturnPath(location?.pathname)));
 };
 const request=async(path,{method='GET',data,redirectOn401=true}={})=>{
  const headers={Accept:'application/json'};
  if(data!==undefined)headers['Content-Type']='application/json';
  if(!['GET','HEAD'].includes(method)&&session?.csrfToken)headers['X-CSRF-Token']=session.csrfToken;
  const response=await fetcher(path,{method,headers,credentials:'same-origin',cache:'no-store',...(data!==undefined?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(15000)});
  if(response.status===401&&redirectOn401)redirect();
  let result;try{result=await response.json();}catch{result={};}
  if(!response.ok)throw Object.assign(Error(response.status===401?'Dit login er udløbet. Log ind igen.':result.error||`Serverfejl (${response.status})`),{status:response.status});
  return result;
 };
 const remember=value=>{
  if(value?.authenticated!==true){session=null;return null;}
  if(!value.user||!['admin','producer'].includes(value.user.role)||typeof value.user.username!=='string'||typeof value.csrfToken!=='string'||!value.csrfToken)throw Error('Serveren sendte et ugyldigt login.');
  session={user:{username:value.user.username,role:value.user.role},csrfToken:value.csrfToken};redirecting=false;
  return {...session.user};
 };
 return {
  request,
  expire:redirect,
  getUser:()=>session?{...session.user}:null,
  async requireSession(){const current=epoch,result=await request('/api/auth/session');if(current!==epoch)return session?{...session.user}:null;const user=remember(result);if(!user)redirect();return user;},
  async login({username,password}){const current=++epoch,result=await request('/api/auth/login',{method:'POST',data:{username:username.trim(),password},redirectOn401:false});if(current!==epoch)return session?{...session.user}:null;return remember(result);},
  async logout(){epoch++;await request('/api/auth/logout',{method:'POST',data:{}});session=null;redirecting=true;onUnauthorized();location?.replace('/login');}
 };
}

export function mountLoginForm({form,username,password,button,status,client,next='/',navigate=value=>globalThis.location.replace(value)}){
 let busy=false;const label=button.textContent;
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return false;
  if(!username.value.trim()||!password.value){status.textContent='Indtast både brugernavn og adgangskode.';return false;}
  busy=true;button.disabled=true;button.textContent='Logger ind…';status.textContent='';form.setAttribute('aria-busy','true');
  try{
   const user=await client.login({username:username.value,password:password.value});
   if(!user)throw Error('Login blev ikke godkendt.');
   password.value='';navigate(safeReturnPath(next));return true;
  }catch(cause){status.textContent=cause.status===401?'Forkert brugernavn eller adgangskode.':cause instanceof TypeError||['TimeoutError','AbortError'].includes(cause?.name)?'Kunne ikke kontakte serveren. Prøv igen.':cause.message||'Login mislykkedes.';return false;}
  finally{busy=false;button.disabled=false;button.textContent=label;form.setAttribute('aria-busy','false');}
 };
}
