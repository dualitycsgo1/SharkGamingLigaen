const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const roleOptions=role=>['admin','producer'].map(value=>`<option value="${value}" ${value===role?'selected':''}>${value==='admin'?'Administrator':'Producer'}</option>`).join('');

export function renderServerSettings(settings,user){
 const bridge=settings?.bridge||{},admin=user?.role==='admin',users=Array.isArray(settings?.users)?settings.users:[];
 const adminCount=users.filter(value=>value.role==='admin').length;
 return `<p data-settings-status class="settings-feedback" role="status" aria-live="polite"></p><section class="account-settings-section"><h3>Live draft-bridge</h3><p>${bridge.workerStatus==='blocked'?'Drafter afviser server-workeren. Vælg “Brug Chrome-bridge” i Studio og hold draftfanen åben, eller få serveradgangen afklaret.':bridge.workerAvailable?'Server-workeren håndterer live draft på serveren, når den er aktiveret. Du behøver ikke holde Chrome åbent på din computer.':'Live draft kan tilkobles med Chrome-udvidelsen, når server-workeren ikke er installeret.'} Kampopsætningen og LHM-HUD’en fungerer også, mens draft-data afventes.</p><form data-bridge-form><label class="settings-check"><input name="workerEnabled" type="checkbox" ${bridge.workerEnabled?'checked':''} ${!bridge.workerAvailable?'disabled data-locked="true"':''}>Server-worker</label><p class="settings-hint">${bridge.workerAvailable?`Workerstatus: ${esc(bridge.workerStatus||'afventer')}`:'Server-workeren er ikke installeret. Chrome-bridgen kan bruges.'}</p><button type="submit" ${!bridge.workerAvailable?'disabled data-locked="true"':''}>Gem bridge-indstillinger</button></form><div class="settings-actions"><button type="button" data-show-bridge>Vis bridge-nøgle</button><button type="button" data-rotate-bridge>Skift bridge-nøgle</button></div><input data-bridge-secret readonly aria-label="Bridge-nøgle" autocomplete="off" hidden><p class="settings-hint">Efter et nøgleskift skal Chrome-bridgen tilkobles igen.</p></section>${admin?`<section class="account-settings-section"><h3>Google Sheets</h3><p>API-nøgle: <strong>${settings.googleSheetsKeyConfigured?'Konfigureret':'Mangler'}</strong>. Den gemte nøgle vises aldrig.</p><form data-sheets-form><label>Ny Sheets API-nøgle<input name="googleSheetsApiKey" type="password" autocomplete="new-password" required></label><div class="settings-actions"><button type="submit">Gem Sheets-nøgle</button><button type="button" data-remove-sheets>Fjern Sheets-nøgle</button></div></form></section><section class="account-settings-section"><h3>Login-brugere</h3><p>Administratorer styrer serverindstillinger og brugere. Producere har adgang til afvikling og bridge. Nye adgangskoder skal have mindst 12 tegn.</p><div class="settings-users">${users.map(account=>`<form class="settings-user" data-user-form data-username="${esc(account.username)}"><div class="settings-user__name">${esc(account.username)}${account.username===user.username?'<span>Dig</span>':''}</div><label>Rolle<select name="role">${roleOptions(account.role)}</select></label><label>Ny adgangskode<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" placeholder="Uændret hvis tom"></label><div class="settings-actions"><button type="submit">Gem bruger</button><button type="button" data-remove-user="${esc(account.username)}" ${account.role==='admin'&&adminCount===1?'disabled data-locked="true" title="Den sidste administrator skal bevares"':''}>Slet bruger</button></div></form>`).join('')}</div><form class="settings-new-user" data-new-user-form><h4>Opret bruger</h4><label>Brugernavn<input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="64" required></label><label>Rolle<select name="role">${roleOptions('producer')}</select></label><label>Adgangskode<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label><button type="submit">Opret bruger</button></form></section>`:'<p class="settings-hint">Du er logget ind som producer. Administratoren håndterer Sheets-nøglen og login-brugere.</p>'}`;
}

export function mountServerSettings({root,client,onSheetsSaved=()=>{}}){
 let settings=null,busy=false,sequence=0;
 const lock=()=>{for(const element of root.querySelectorAll('input,select,button'))element.disabled=busy||element.dataset.locked==='true';};
 const message=(text,error=false)=>{const node=root.querySelector('[data-settings-status]');if(node){node.textContent=text;node.classList.toggle('is-error',error);}};
 const fetchSettings=async()=>{settings=await client.request('/api/settings');render();};
 const run=async(task,success,{refresh=true}={})=>{
  if(busy)return false;busy=true;lock();message('Gemmer…');
  try{await task();if(refresh)await fetchSettings();message(success);return true;}
  catch(cause){message(cause.message||'Handlingen mislykkedes.',true);return false;}
  finally{busy=false;lock();}
 };
 const render=()=>{
  root.innerHTML=renderServerSettings(settings,client.getUser());
  const find=selector=>root.querySelector(selector);
  find('[data-bridge-form]').onsubmit=event=>{event.preventDefault();const enabled=new FormData(event.target).has('workerEnabled');return run(()=>client.request('/api/settings/bridge',{method:'POST',data:{workerEnabled:enabled}}),'Bridge-indstillinger er gemt.');};
  find('[data-show-bridge]').onclick=()=>run(async()=>{const result=await client.request('/api/bridge-key',{method:'POST',data:{}});const field=find('[data-bridge-secret]');field.value=result.key;field.hidden=false;},'Kopiér nøglen til Draft Bridge-udvidelsen.',{refresh:false});
  find('[data-rotate-bridge]').onclick=()=>run(()=>client.request('/api/settings/bridge',{method:'POST',data:{rotateKey:true}}),'Bridge-nøglen er skiftet. Tilkobl Chrome-bridgen igen.');
  const sheets=find('[data-sheets-form]');
  if(sheets)sheets.onsubmit=event=>{
   event.preventDefault();const key=String(new FormData(sheets).get('googleSheetsApiKey')||'').trim();
   if(!key){message('Indtast den nye Sheets API-nøgle.',true);return;}
   return run(async()=>{await client.request('/api/settings',{method:'POST',data:{googleSheetsApiKey:key}});await onSheetsSaved();},'Sheets-nøglen er gemt.');
  };
  const removeSheets=find('[data-remove-sheets]');
  if(removeSheets)removeSheets.onclick=()=>{
   if(removeSheets.dataset.confirmed!=='true'){removeSheets.dataset.confirmed='true';removeSheets.textContent='Bekræft fjernelse';message('Klik igen for at fjerne Sheets-nøglen. Nye ligaopslag vil kræve en nøgle.');return;}
   return run(async()=>{await client.request('/api/settings',{method:'POST',data:{googleSheetsApiKey:''}});await onSheetsSaved();},'Sheets-nøglen er fjernet.');
  };
  for(const form of root.querySelectorAll('[data-user-form]'))form.onsubmit=event=>{
   event.preventDefault();const fields=new FormData(form),password=String(fields.get('password')||'');
   return run(()=>client.request('/api/auth/users',{method:'POST',data:{username:form.dataset.username,role:fields.get('role'),...(password?{password}:{})}}),'Brugeren er opdateret.');
  };
  for(const button of root.querySelectorAll('[data-remove-user]'))button.onclick=()=>{
   if(button.dataset.confirmed!=='true'){button.dataset.confirmed='true';button.textContent='Bekræft sletning';message(`Klik igen for at slette ${button.dataset.removeUser}.`);return;}
   return run(()=>client.request('/api/auth/users/'+encodeURIComponent(button.dataset.removeUser),{method:'DELETE',data:{}}),'Brugeren er slettet.');
  };
  const add=find('[data-new-user-form]');if(add)add.onsubmit=event=>{
   event.preventDefault();const fields=new FormData(add);
   return run(()=>client.request('/api/auth/users',{method:'POST',data:{username:String(fields.get('username')||'').trim(),role:fields.get('role'),password:fields.get('password')}}),'Brugeren er oprettet.');
  };
  lock();
 };
 return {async load(){
  if(busy)return;busy=true;const current=++sequence;
  if(!settings)root.innerHTML='<p data-settings-status class="settings-feedback" role="status">Henter indstillinger…</p>';
  lock();
  try{const next=await client.request('/api/settings');if(current!==sequence)return;settings=next;render();}
  catch(cause){message(cause.message||'Indstillingerne kunne ikke hentes.',true);}
  finally{busy=false;lock();}
 }};
}
