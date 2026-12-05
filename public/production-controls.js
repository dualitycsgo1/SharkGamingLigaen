import {mountSeriesControls,parseSeriesFormat,renderSetupFormat,seriesFormatLabel} from './series-controls.js';
import {mountSideControls} from './side-controls.js';
import {secureRandomUUID} from './browser-crypto.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const cueNames={match:'Næste kamp',standings:'Stillingen',today:'Øvrige kampe i dag',projection:'På spil',lineup1:'Holdkort · hjemme',lineup2:'Holdkort · ude',draft:'Live draft',clear:'Rent kamerabillede'};
export function formatBridgeResult(result,{setupSaved=false}={}){
 const workerMessages={starting:'Serveren starter; afventer draft-data.',opening:'Serveren åbner draften; afventer draft-data.',waiting:'Serveren afventer draft-data.',retrying:'Serveren forsøger at genoprette forbindelsen; ingen bekræftede live-data.',stopped:'Server-workeren er stoppet. Kontrollér serverforbindelsen.',blocked:'Drafter afviser server-browseren. Live draft er ikke forbundet. Vælg “Brug Chrome-bridge” i Studio, eller få serveradgangen afklaret.',idle:'Server-workeren afventer et draft-room.',connected:'Serveren modtager draft-data.'};
 const message=result?.worker?(workerMessages[result.status]||'Serveren afventer draft-data.'):result?.pending?'Kontrollerer forbindelsen…':result?.ok?'Chrome-bridge tilkoblet. Åbn draft-linket i samme browser.':result?.error||'Forbindelsen kunne ikke etableres. Live draft afventer.';
 return `${setupSaved?'Setup gemt. Kampen er klar i LHM-HUD’en. ':''}Draft: ${message}`;
}
export async function connectBridge(post,forceExtension=false){
 const {key,workerEnabled,workerStatus}=await post('/api/bridge-key');if(workerEnabled&&!forceExtension)return {ok:workerStatus==='connected',worker:true,status:workerStatus||'waiting'};
 const nonce=secureRandomUUID();
 const wait=new Promise(resolve=>{const handler=e=>{if(e.source===window&&e.origin===location.origin&&e.data?.type==='shark:configured'&&e.data.nonce===nonce){clearTimeout(timer);removeEventListener('message',handler);resolve(e.data);}};const timer=setTimeout(()=>{removeEventListener('message',handler);resolve({ok:false,error:'Udvidelsen er ikke tilkoblet denne side. Åbn panelet i Chrome med Draft Bridge installeret. Ved VPS: giv serveradressen adgang i udvidelsens popup.'});},8000);addEventListener('message',handler);});
 window.postMessage({type:'shark:configure',nonce,key},location.origin);return wait;
}
export function mountSetup({root,state,getState=()=>state,post,onDone,onDirty,action}){
 const owner=secureRandomUUID();root.dataset.setupOwner=owner;
 let step=1,leagues=[],data=null,leagueId=state.setup?.leagueId||'',matchId=state.setup?.matchId||'',draftUrl=state.setup?.draftUrl||'',interval=state.setup?.interval||14,error='',errorStatus=0,leagueError='',loading=false,leagueRequest=0,leaguesLoaded=false;
 let manualFormat=(state.setup?.formatSource||state.setup?.series?.formatSource)==='manual'?(state.setup.format||state.setup.series?.format||''):'';
 const current=()=>root.isConnected&&root.dataset.setupOwner===owner;
 const divisionOptions=chosen=>`<option value="">Vælg division…</option>${leagues.map(league=>`<option value="${esc(league.id)}" ${league.id===chosen?'selected':''}>${esc(league.name)}</option>`).join('')}`;
 const render=()=>{
  if(!current())return;
  const match=data?.matches.find(value=>value.id===matchId);
  const sheetFormat=parseSeriesFormat(match?.format);
  const selectedFormat=sheetFormat?.format||manualFormat;
  const teamName=id=>data?.teams.find(team=>team.id===id)?.name||'';
  let content;
  if(step===1)content=`<h3>Hvilken division dækker I?</h3><label>Division<select name="division" ${loading?'disabled':''}>${divisionOptions(leagueId)}</select></label><p>Hold, stillinger og kampprogram hentes fra divisionens ark.</p>`;
  else if(step===2)content=`<h3>Vælg dagens kamp</h3><p>${esc(data?.name)} · ${data?.matches.length||0} kampe</p><label>Kamp<select name="match" required><option value="">Vælg kamp…</option>${data.matches.map(value=>`<option value="${esc(value.id)}" ${value.id===matchId?'selected':''}>${esc(value.date)} · ${esc(value.time)} — ${esc(teamName(value.team1Id))} / ${esc(teamName(value.team2Id))}${value.completed?' · Afsluttet':''}</option>`).join('')}</select></label>${renderSetupFormat(match,manualFormat)}${data.stale?'<p class="info">Gemte data: Sheets kunne ikke opdateres.</p>':''}`;
  else content=`<h3>Forbind live draft</h3><label>Draft-URL<input name="draftUrl" type="url" required value="${esc(draftUrl)}" placeholder="https://drafter.lol/draft/…?game=1"></label><label>Pauserotation · sekunder per grafik<input name="interval" type="number" min="8" max="60" value="${esc(interval)}" required></label><div class="setup-summary"><b>${esc(data.name)}</b><p>${esc(teamName(match?.team1Id))} <span>vs</span> ${esc(teamName(match?.team2Id))}</p><small class="setup-summary-format">${seriesFormatLabel(selectedFormat)}</small></div><p>LHM-HUD’en bruger kampen straks, når du trykker Klargør produktion. Pause og Studio klargøres i preview; OBS-program skifter ved TAKE.</p><p class="setup-footnote">Server-bridgen åbner draften automatisk, når Chromium-workeren er installeret. Chrome-udvidelsen kan bruges som alternativ.</p>`;
  root.innerHTML=`<div class="setup-wrap">${getState().setup?.lol?'<div data-setup-sides></div>':''}<div class="setup-intro"><span class="eyebrow">KAMPDAGENS OPSÆTNING</span><h2>Kampopsætning</h2></div><ol class="setup-steps">${['Division','Kamp','Draft & forbindelse'].map((label,index)=>`<li class="${step===index+1?'current':step>index+1?'done':''}"><span>${index+1}</span>${label}</li>`).join('')}</ol><form id="setup-form" class="setup-card">${content}<p class="setup-error" data-setup-league-error role="alert">${esc(leagueError)}</p><p class="setup-error" data-setup-form-error role="alert">${esc(error)}</p><div class="setup-actions">${step>1?`<button type="button" id="setup-back" ${loading?'disabled':''}>Tilbage</button>`:''}<button class="primary" type="submit" ${loading?'disabled':''}>${loading?'Henter…':step===3?'Klargør produktion':'Fortsæt'}</button></div></form></div>`;
  const sides=root.querySelector('[data-setup-sides]');if(sides&&action)mountSideControls({root:sides,state:getState(),getState,action});
  const form=root.querySelector('form');
  root.querySelector('#setup-back')?.addEventListener('click',()=>{
   if(loading)return;
   if(step===3){const values=new FormData(form);draftUrl=values.get('draftUrl');interval=Number(values.get('interval'));}
   step--;error='';render();
  });
  const matchSelect=root.querySelector('[name="match"]');
  if(matchSelect)matchSelect.onchange=()=>{if(matchId!==matchSelect.value)manualFormat='';matchId=matchSelect.value;error='';render();};
  const formatSelect=root.querySelector('[name="format"]');
  if(formatSelect)formatSelect.onchange=()=>{manualFormat=formatSelect.value;};
  form.oninput=()=>onDirty();
  form.onsubmit=async event=>{
   event.preventDefault();if(loading)return;
   const values=new FormData(event.target);error='';errorStatus=0;
   try{
    if(step===1){
     const chosen=values.get('division');if(!chosen)throw Error('Vælg en division');
     if(chosen!==leagueId){matchId='';manualFormat='';}
     leagueId=chosen;loading=true;render();data=await post('/api/league',{id:leagueId});step=2;
    }else if(step===2){
     matchId=values.get('match');const chosen=data.matches.find(value=>value.id===matchId);
     if(!chosen)throw Error('Vælg en kamp');
     if(!parseSeriesFormat(chosen.format)){
      manualFormat=parseSeriesFormat(values.get('format'))?.format||'';
      if(!manualFormat)throw Error('Vælg BO1, BO3 eller BO5, før du fortsætter.');
     }
     step=3;
    }else{
     const chosen=data.matches.find(value=>value.id===matchId);
     const override=!parseSeriesFormat(chosen?.format);
     if(override&&!parseSeriesFormat(manualFormat))throw Error('Vælg et gyldigt serieformat i kampvalget.');
     draftUrl=values.get('draftUrl');interval=Number(values.get('interval'));loading=true;render();
     const next=await post('/api/setup',{leagueId,matchId,draftUrl,interval,...(override?{format:manualFormat}:{}),revision:getState().revision});
     onDone(next);return;
    }
   }catch(cause){error=cause.message;errorStatus=cause.status||0;}
   finally{loading=false;render();}
  };
 };
 const refreshLeagues=async supplied=>{
  const request=++leagueRequest;
  try{
   const result=supplied??await post('/api/leagues');
   if(!current()||request!==leagueRequest)return false;
   if(!Array.isArray(result?.leagues))throw Error('Serveren sendte en ugyldig divisionsliste.');
   const select=root.querySelector('[name="division"]');
   const chosen=select?(leaguesLoaded?select.value:select.value||leagueId):leagueId;
   leagues=result.leagues;leaguesLoaded=true;leagueError='';
   // Keep the wizard step, draft fields, selected match and focused DOM nodes.
   if(select){select.innerHTML=divisionOptions(chosen);select.value=chosen;}
   const leagueNotice=root.querySelector('[data-setup-league-error]');if(leagueNotice)leagueNotice.textContent='';
   if(errorStatus===401||errorStatus===403){error='';errorStatus=0;const formNotice=root.querySelector('[data-setup-form-error]');if(formNotice)formNotice.textContent='';}
   return true;
  }catch(cause){
   if(!current()||request!==leagueRequest)return false;
   leagueError=cause.message;const leagueNotice=root.querySelector('[data-setup-league-error]');if(leagueNotice)leagueNotice.textContent=leagueError;
   return false;
  }
 };
 render();void refreshLeagues();
 return {refreshLeagues};
}
export function mountRundown({root,state,getState=()=>state,channel,stage,onDirty,action,post,notice}){
 const s=state.preview[channel],setup=state.setup;
 const cues=channel==='pause'?['match','standings','today','projection','lineup1','lineup2']:['draft','lineup1','lineup2','match','clear'];
 const label=c=>c==='lineup1'?setup.team1:c==='lineup2'?setup.team2:cueNames[c];
 const active=channel==='pause'?s.cue:s.graphic;
 root.innerHTML=`<div class="production-summary"><div><span class="eyebrow">${esc(setup.leagueName)}</span><h2>${esc(setup.team1)} <span>vs</span> ${esc(setup.team2)}</h2></div><span id="bridge-status" class="tag">DRAFT · AFVENTER</span></div><div class="rundown-heading"><h3>${channel==='pause'?'Pauserotation':'Studiegrafikker'}</h3><p>${channel==='pause'?'Vælg indslag til preview.':'Vælg grafik. Tryk TAKE for at sende den på.'}</p></div><div class="rundown-grid">${cues.map((c,i)=>`<button type="button" class="rundown-cue ${active===c?'selected':''}" data-production-cue="${c}"><span class="cue-type">${c==='lineup1'||c==='lineup2'?'HOLDKORT':channel==='pause'?['KAMP','STILLING','KAMPPROGRAM','SCENARIER'][i]:c==='draft'?'PICK / BAN':c==='clear'?'CLEAR':'KAMP'}</span><strong>${esc(label(c))}</strong><span class="cue-bottom">${active===c?'I PREVIEW':'Vælg til preview'}<i></i></span></button>`).join('')}</div>${channel==='pause'?`<form id="rotation-form" class="rotation-bar"><label><input name="enabled" type="checkbox" ${s.rotation?.enabled?'checked':''}>Automatisk rotation</label><label>Sekunder per grafik<input name="interval" type="number" min="8" max="60" value="${s.rotation?.interval||14}"></label><button type="submit">Opdatér preview</button><p>Preview står stille. TAKE starter rotationen i program.</p></form><div class="rotation-live-state">PROGRAM: ${state.program.pause.rotation?.enabled?'AUTOMATISK ROTATION':'FAST GRAFIK'}</div><p class="small-note">Sejr: 3 point. Nederlag: 0. Tiebreak: indbyrdes opgør / intern stilling, derefter samlet map-difference. Interval ved forskellig mapscore eller uafgjort tiebreak.</p>`:`<div class="studio-tools"><a class="button-link" href="${esc(setup.draftUrl)}" target="_blank" rel="noreferrer">Åbn draft i ny fane</a><button type="button" id="connect-bridge">Brug Chrome-bridge</button><p>Blue/red-ændringer gælder straks i LHM-HUD’en. Studio-grafikken skifter ved TAKE.</p><p id="bridge-message">Draften opdateres live, når den er taget på. Skift mellem grafikker kræver altid TAKE.</p></div>`}`;
 const seriesRoot=root.ownerDocument.createElement('div');seriesRoot.className='series-mount';root.querySelector('.production-summary').after(seriesRoot);
 mountSeriesControls({root:seriesRoot,state,getState,action,notice});
 root.querySelectorAll('[data-production-cue]').forEach(b=>b.onclick=()=>{const current=getState().preview[channel];return stage({...current,...(channel==='pause'?{cue:b.dataset.productionCue,rotation:{...current.rotation,enabled:false}}:{graphic:b.dataset.productionCue})});});
 root.querySelector('#rotation-form')?.addEventListener('input',()=>onDirty());
 root.querySelector('#rotation-form')?.addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target),current=getState().preview[channel];stage({...current,cue:'match',rotation:{...current.rotation,enabled:f.has('enabled'),interval:Number(f.get('interval'))}});});
 const bridgeButton=root.querySelector('#connect-bridge');
 bridgeButton?.addEventListener('click',async()=>{if(bridgeButton.disabled)return;bridgeButton.disabled=true;notice(formatBridgeResult({pending:true},{setupSaved:true}));try{notice(formatBridgeResult(await connectBridge(post,true),{setupSaved:true}));}catch(e){notice(formatBridgeResult({error:e.message},{setupSaved:true}));}finally{bridgeButton.disabled=false;}});
}
