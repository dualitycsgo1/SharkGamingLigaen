export async function validateProducerToken(value,{fetcher=globalThis.fetch}={}){
 const token=String(value??'').trim();
 const response=await fetcher('/api/leagues',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:'{}',signal:AbortSignal.timeout(8000)});
 if(response.status===401)throw Error('Forkert producentnøgle. Kontrollér nøglen, og prøv igen.');
 if(response.status===403)throw Error('Serveren afviste login fra denne side. Åbn kontrolpanelet fra serverens egen adresse.');
 if(!response.ok)throw Error(`Serveren kunne ikke kontrollere nøglen (HTTP ${response.status}). Prøv igen.`);
 const catalog=await response.json();
 if(!Array.isArray(catalog?.leagues)||catalog.leagues.some(league=>!league||typeof league.id!=='string'||typeof league.name!=='string'))throw Error('Serveren sendte en ugyldig divisionsliste. Nøglen er ikke gemt.');
 return {token,catalog};
}

export function mountProducerAuth({form,input,button,status,storage=globalThis.sessionStorage,fetcher=globalThis.fetch,onAuthenticated=()=>{}}){
 let busy=false,edits=0;
 input.value=storage.getItem('controlToken')||'';
 const label=button.textContent;
 const message=(text,error=false)=>{status.textContent=text;status.hidden=!text;status.className=error?'setup-error':'info';};
 input.oninput=()=>{edits++;input.removeAttribute('aria-invalid');message();};
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return false;
  const submittedEdits=edits,candidate=input.value;
  busy=true;button.disabled=true;button.textContent='Kontrollerer…';form.setAttribute('aria-busy','true');input.removeAttribute('aria-invalid');message('Kontrollerer producentnøglen…');
  try{
   const {token,catalog}=await validateProducerToken(candidate,{fetcher});
   if(edits!==submittedEdits){message('Nøglefeltet er ændret. Kontrollér og gem den nye indtastning.');return false;}
   try{storage.setItem('controlToken',token);}catch{throw Error('Browseren kunne ikke gemme nøglen. Tillad sessionslagring, og prøv igen.');}
   input.value=token;
   message('Producentnøglen er godkendt og gemt i denne fane. Du kan lukke vinduet og fortsætte.');
   try{await onAuthenticated(catalog);}catch{message('Nøglen er godkendt og gemt, men divisionerne kunne ikke opdateres. Prøv at kontrollere nøglen igen.',true);}
   return true;
  }catch(cause){
   if(edits!==submittedEdits){message('Nøglefeltet er ændret. Kontrollér og gem den nye indtastning.');return false;}
   const connection=cause instanceof TypeError||['TimeoutError','AbortError'].includes(cause?.name);
   message(connection?'Kunne ikke kontakte serveren. Nøglen er ikke gemt; prøv igen.':cause?.message||'Nøglen kunne ikke kontrolleres. Prøv igen.',true);
   input.setAttribute('aria-invalid','true');return false;
  }finally{busy=false;button.disabled=false;button.textContent=label;form.setAttribute('aria-busy','false');}
 };
}
