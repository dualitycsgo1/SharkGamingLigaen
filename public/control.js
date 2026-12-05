import {mountInterview} from './interview-controls.js';
import {mountSetup,mountRundown,connectBridge,cueNames} from './production-controls.js';
import {mountLeagueControls,readLeagueSelection} from './league-controls.js';
import {mountCountdownControls} from './countdown-controls.js';
import {mergeControllerState} from './control-state.js';
import {createSessionClient} from './session-client.js';
import {mountServerSettings} from './server-settings.js';
const sessionClient=createSessionClient({onUnauthorized:()=>{document.body.hidden=true;}});
async function startControl(){
 const signedIn=await sessionClient.requireSession();if(!signedIn)return;
 try{sessionStorage.removeItem('controlToken');}catch{}
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const screens=['01-Starting-Soon.png','02-Be-Right-Back.png','05-Technical-Pause.png','03-Stream-Ending.png','04-Stream-Offline.png'];
const labels=['Starting soon','Kort pause','Teknisk pause','Tak for i dag','Offline'];
const banners=['04-Powered-By-Banner.png','01-Use-Code-Lower-Third.png','02-My-PC-Square.png','03-Fullscreen-CTA.png'];
const bannerLabels=['Powered by Shark','Use code · Lower third','My PC · Kvadrat','Fullscreen CTA'];
let state,channel='setup',dirty=false,editRevision=0,connected=false,busy=false,setupEditor=null;
const names={setup:'Setup',pause:'Pause',studio:'Studio',ingame:'In Game',interview:'Interview'};
const subtitles={setup:'Division, kamp og draft.',pause:'Pausegrafikker og nedtælling.',studio:'Grafik over kamerabilledet.',ingame:'Sponsorrotation.',interview:'Spillerinterview · fuldskærm.'};
function notice(message=''){$('#notice').textContent=message;}
async function post(path,data={}){return sessionClient.request(path,{method:'POST',data});}
function flags(){
 countdown.setAvailability({connected,busy});
 $('#take').disabled=channel==='setup'||!connected||dirty||busy;$('#blackout').disabled=!connected||busy;
 $('#cue-status').textContent=dirty?'Felter ændret · opdatér preview først':'Preview er klar';
 $('#blackout').textContent=state?.blackout[channel]?'Vis output igen':'Skjul output';
 $('#program-status').textContent=state?.blackout[channel]?'SKJULT':'OUTPUT';
}
function accept(next){const merged=mergeControllerState(state,next);if(merged===state)return;const changed=!state||state.revision!==merged.revision;state=merged;countdown.update(state);if(!dirty&&changed)renderEditor();renderCaptions();flags();}
async function action(type,extra={},reportError=e=>notice(e.message)){if(busy)return;const revision=state.revision;busy=true;flags();try{const next=await post('/api/action',{type,channel,revision,...extra});if(type==='timer'&&dirty&&editRevision===revision)editRevision=next.revision;accept(next);notice();return true;}catch(e){reportError(e);return false;}finally{busy=false;flags();}}
const countdown=mountCountdownControls({root:$('#global-countdown'),onCommand:async payload=>{
 let failure;const ok=await action('timer',{...payload,channel:channel==='setup'?'pause':channel},error=>{failure=error;});
 if(!ok)throw failure||Error('En anden handling er i gang. Prøv igen.');
 return true;
}});
const input=(name,label,value,type='text',attrs='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const check=(name,label,value)=>`<label><input type="checkbox" name="${name}" ${value?'checked':''}>${label}</label>`;
function renderEditor(){
 if(!state)return;setupEditor=null;delete $('#editor').dataset.setupOwner;delete $('#editor').dataset.interviewOwner;editRevision=state.revision;
 if(channel==='setup'){setupEditor=mountSetup({root:$('#editor'),state,getState:()=>state,post,action,onDirty:()=>{dirty=true;flags();},onDone:next=>{dirty=false;accept(next);select('pause');notice('Kampen er klar i LHM-HUD’en. Forbinder Draft Bridge…');connectBridge(post).then(r=>notice(r.ok?(r.worker?'Setup gemt. Serveren åbner draften automatisk.':'Setup gemt. Bridge tilkoblet; åbn draften i Chrome.'):r.error)).catch(e=>notice(e.message));}});return;}
 const s=state.preview[channel];
 if(channel==='interview'){mountInterview({root:$('#editor'),state,post,stage:async scene=>{const ok=await action('stage',{scene});if(ok){dirty=false;renderEditor();flags();}return ok;},onDirty:()=>{dirty=true;flags();},discard:()=>{dirty=false;renderEditor();flags();},notice});return;}
 if(state.setup&&channel!=='ingame'){mountRundown({root:$('#editor'),state,getState:()=>state,channel,stage:async scene=>{const ok=await action('stage',{scene});if(ok){dirty=false;renderEditor();flags();}return ok;},onDirty:()=>{dirty=true;flags();},action,post,notice});tick();return;}
 let content='';
 if(channel==='pause')content=`<div class="section-head"><div><h2>Holdinggrafikker</h2><p>Vælg en grafik til preview. Program ændres først ved TAKE.</p></div><span class="tag">5 CUES</span></div><div class="cues">${screens.map((f,i)=>`<button type="button" class="cue ${f===s.screen?'selected':''}" data-screen="${f}"><img src="/assets/${f}" alt=""><span>${labels[i]} <em>0${i+1}</em></span></button>`).join('')}</div><div class="editor-grid"><div class="panel"><h3>Næste kamp</h3><div class="row">${input('team1','Hold 1',s.team1,'text','maxlength="60"')}${input('team2','Hold 2',s.team2,'text','maxlength="60"')}</div>${input('info','Information',s.info,'text','maxlength="120"')}</div><div class="panel"><h3>Visning af nedtælling</h3>${check('showTimer','Vis nedtælling på grafikken',s.showTimer)}<p>Tiden styres i Global nedtælling ovenfor. Visningen gemmes i preview og sendes på ved TAKE; uret fortsætter uafhængigt.</p></div></div>`;
 if(channel==='studio')content=`<div class="section-head"><div><h2>Draft-kontrol</h2><p>Manuel afvikling eller live-data fra browser-bridge.</p></div><span id="bridge-status" class="tag">BRIDGE</span></div><div class="editor-grid"><div class="panel"><h3>Hold & kamp</h3><div class="row">${input('team1','Blue side',s.team1,'text','maxlength="60"')}${input('team2','Red side',s.team2,'text','maxlength="60"')}</div><div class="row">${input('score1','Blue score',s.score1,'number','min="0" max="99"')}${input('score2','Red score',s.score2,'number','min="0" max="99"')}${input('game','Game',s.game,'number','min="1" max="5"')}</div>${input('phase','Fase / overskrift',s.phase,'text','maxlength="80"')}</div><div class="panel"><h3>Drafter.lol</h3><label>Datakilde<select name="source"><option value="manual" ${s.source==='manual'?'selected':''}>Manuel / API-import</option><option value="bridge" ${s.source==='bridge'?'selected':''}>Live browser-bridge</option></select></label>${input('room','Draft-room URL eller ID',s.room,'text','placeholder="https://drafter.lol/draft/…" maxlength="200"')}${check('follow','Følg live i program efter TAKE',s.follow)}<div class="button-row"><button id="import-draft" type="button">Importér afsluttet draft</button><button id="bridge-help" type="button">Opsæt live-bridge</button></div><p class="info">API-import henter kun afsluttede drafts. Live kræver udvidelsen og et åbent draft-room. Kun det valgte room og game må opdatere program.</p></div></div><div class="editor-grid" style="margin-top:22px">${['blue','red'].map(side=>`<div class="panel"><h3>${side==='blue'?'Blue':'Red'} side · picks & bans</h3>${['Picks','Bans'].map(kind=>`<div class="draft-inputs">${s[side+kind].map((v,i)=>input(side+kind+i,`${kind==='Picks'?'Pick':'Ban'} ${i+1}`,v,'text','maxlength="40"')).join('')}</div>`).join('')}</div>`).join('')}</div>`;
 if(channel==='ingame')content=`<div class="section-head"><div><h2>Sponsorrotation</h2><p>De valgte grafikker vises i rækkefølge. Rotation starter ved TAKE.</p></div><span class="tag">TRANSPARENT OUTPUT</span></div><div class="editor-grid"><div class="panel"><h3>Playlist</h3><div class="playlist">${banners.map((f,i)=>`<label><input type="checkbox" name="banner" value="${f}" ${s.playlist.includes(f)?'checked':''}><img src="/assets/${f}" alt=""><span>${bannerLabels[i]}</span></label>`).join('')}</div><p>Fullscreen CTA dækker hele spillet, når den er valgt.</p></div><div class="panel"><h3>Afvikling</h3>${check('enabled','Sponsoraktivering slået til',s.enabled)}<div class="row">${input('interval','Sekunder per grafik',s.interval,'number','min="3" max="600"')}${input('width','Bredde i px',s.width,'number','min="200" max="1920"')}</div><label>Placering<select name="position">${[['bottom-right','Nederst til højre'],['bottom-left','Nederst til venstre'],['top-right','Øverst til højre'],['top-left','Øverst til venstre']].map(([v,l])=>`<option value="${v}" ${s.position===v?'selected':''}>${l}</option>`).join('')}</select></label>${input('code','Creator code (på Use code-grafikken)',s.code,'text','maxlength="30"')}</div></div>`;
 $('#editor').innerHTML=`<form id="scene-form">${channel!=='ingame'?'<div id="league-controls"></div>':''}${content}<div class="save-row"><button class="primary" type="submit">Opdatér preview</button><button type="button" id="discard">Genindlæs felter</button><p>Ændringer er ikke live før TAKE.</p></div></form>`;
 $('#scene-form').addEventListener('input',()=>{dirty=true;flags();});
 $('#scene-form').onsubmit=async e=>{e.preventDefault();await saveForm();};
 $('#discard').onclick=()=>{dirty=false;renderEditor();flags();notice();};
 document.querySelectorAll('[data-screen]').forEach(b=>b.onclick=async()=>{if(dirty){notice('Opdatér preview eller genindlæs felterne, før du skifter grafik.');return;}await action('stage',{scene:{...state.preview.pause,screen:b.dataset.screen}});});
 if($('#bridge-help'))$('#bridge-help').onclick=openSettings;
 if($('#import-draft'))$('#import-draft').onclick=async()=>{try{const f=new FormData($('#scene-form'));notice('Henter afsluttet draft…');const result=await post('/api/drafter',{room:f.get('room'),game:Number(f.get('game'))});for(const [k,v]of Object.entries(result.data)){if(Array.isArray(v))v.forEach((value,i)=>$('#scene-form').elements[k+i].value=value);else $('#scene-form').elements[k].value=v;}$('#scene-form').elements.source.value='manual';dirty=true;flags();notice('Import hentet. Opdatér preview, kontrollér grafikken og tryk TAKE.');}catch(e){notice(e.message);}};
 if(channel!=='ingame')mountLeagueControls({root:$('#league-controls'),form:$('#scene-form'),scene:s,channel,post,onChange:()=>{dirty=true;flags();}});
 tick();
}
function readForm(){const f=new FormData($('#scene-form')),s=structuredClone(state.preview[channel]);for(const k of Object.keys(s)){if(f.has(k)&&!Array.isArray(s[k])&&typeof s[k]!=='object')s[k]=typeof s[k]==='number'?Number(f.get(k)):f.get(k);}
 if(channel==='pause')s.showTimer=f.has('showTimer');
 if(channel==='studio'){s.follow=f.has('follow');for(const k of ['bluePicks','redPicks','blueBans','redBans'])s[k]=Array.from({length:5},(_,i)=>f.get(k+i));}
 if(channel==='ingame'){s.enabled=f.has('enabled');s.playlist=f.getAll('banner');s.startedAt=Date.now();}
 if(channel!=='ingame')s.selection=readLeagueSelection($('#scene-form'));
 return s;}
async function saveForm(){if(busy)return;busy=true;flags();try{const scene=readForm();const next=await post('/api/action',{type:'stage',channel,revision:editRevision,scene});dirty=false;accept(next);notice('Preview opdateret. Klar til TAKE.');}catch(e){notice(e.message);}finally{busy=false;flags();}}
function renderCaptions(){if(channel==='setup')return;for(const bus of ['preview','program']){const s=state[bus][channel];$(`#${bus}-caption`).textContent=channel==='interview'?(s.player?`${s.player.name} · ${s.player.role}`:'Vælg spiller'):state.setup&&channel!=='ingame'?(channel==='pause'?(s.rotation?.enabled?'Automatisk rotation':cueNames[s.cue]):cueNames[s.graphic]||'Live draft'):channel==='pause'?(s.selection&&s.selection.graphic!=='holding'?({match:'Kampkort',standings:'Stilling',schedule:'Kampprogram'}[s.selection.graphic]+' · '+s.league?.name):labels[screens.indexOf(s.screen)]):channel==='studio'?`${s.team1} vs ${s.team2} · Game ${s.game}`:`${s.playlist.length} grafikker · ${s.interval} sek. per grafik`;}}
function select(c){if(dirty){notice('Opdatér preview eller genindlæs felterne, før du skifter kilde.');return;}channel=c;document.querySelectorAll('[data-channel]').forEach(b=>b.classList.toggle('active',b.dataset.channel===c));$('#title').textContent=names[c];$('#subtitle').textContent=subtitles[c];document.querySelectorAll('.monitors,.takebar,.output-link').forEach(el=>el.hidden=c==='setup');document.body.classList.toggle('setup-active',c==='setup');if(c==='setup'){renderEditor();flags();notice();return;}$('#preview').src=`/output/${c}?bus=preview`;$('#program').src=`/output/${c}`;const u=`${location.origin}/output/${c}`;$('#source-link').href=u;$('#source-link').textContent=u;renderEditor();if(state)renderCaptions();flags();notice();}
$('#take').onclick=()=>action('take');$('#blackout').onclick=()=>action('blackout');
addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();if(!$('#take').disabled)action('take');}});
document.querySelectorAll('[data-channel]').forEach(b=>b.onclick=()=>select(b.dataset.channel));
const settingsControls=mountServerSettings({root:$('#server-settings'),client:sessionClient,onSheetsSaved:async()=>{if(channel==='setup')await setupEditor?.refreshLeagues();}});
function openSettings(){$('#settings').showModal();void settingsControls.load();}
$('#settings-button').onclick=openSettings;
function showAccount(user){$('#account-name').textContent=user.username;$('#account-role').textContent=user.role==='admin'?'Administrator':'Producer';}
showAccount(signedIn);
$('#logout').onclick=async()=>{if($('#logout').disabled)return;$('#logout').disabled=true;try{await sessionClient.logout();}catch(cause){notice(cause.message);$('#logout').disabled=false;}};
let sessionCheck;
function checkSession(){if(sessionCheck)return sessionCheck;const previous=sessionClient.getUser();sessionCheck=sessionClient.requireSession().then(user=>{if(user){showAccount(user);if(previous?.role!==user.role&&$('#settings').open)void settingsControls.load();}}).catch(cause=>{if(cause.status!==401)notice('Loginstatus kunne ikke kontrolleres. Kontrollér serverforbindelsen.');}).finally(()=>{sessionCheck=null;});return sessionCheck;}
addEventListener('focus',()=>void checkSession());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkSession();});setInterval(checkSession,60000);
$('#all-links').innerHTML=['pause','studio','ingame','interview'].map(c=>`<a href="/output/${c}" target="_blank">${location.origin}/output/${c}</a>`).join('');
$('#copy-source').onclick=async()=>{try{await navigator.clipboard.writeText($('#source-link').href);notice('OBS-URL kopieret.');}catch{notice('Kopiér URL’en fra linket. Browseren tillader ikke clipboard her.');}};
const events=new EventSource('/api/events');events.addEventListener('auth-expired',()=>{events.close();sessionClient.expire();});events.onopen=()=>{connected=true;$('#connection').textContent='● Server forbundet';$('#connection').classList.remove('offline');flags();};events.onerror=()=>{connected=false;$('#connection').textContent='Forbindelse afbrudt';$('#connection').classList.add('offline');flags();void checkSession();};events.onmessage=e=>accept(JSON.parse(e.data));
function tick(){countdown.tick();const now=Date.now();$('#clock').textContent=new Date(now).toLocaleTimeString('da-DK');if(!state)return;if($('#bridge-status')){const b=state.bridge;$('#bridge-status').textContent=now-b.receivedAt<10000?`BRIDGE · ${b.room} / G${b.game}`:(state.worker?.enabled?({'starting':'SERVER · STARTER','opening':'SERVER · ÅBNER DRAFT','waiting':'SERVER · AFVENTER DRAFT-DATA','retrying':'SERVER · GENFORBINDER','stopped':'SERVER · STOPPET','blocked':'SERVER · AFVIST AF DRAFTER · BRUG CHROME-BRIDGE','idle':'SERVER · KLAR'}[state.worker.status]||'SERVER · AFVENTER DATA'):'BRIDGE · INGEN NYE DATA');}}
select('setup');setInterval(tick,500);

}
startControl().catch(cause=>{const target=document.querySelector('#notice');if(target)target.textContent=cause.message||'Kontrolpanelet kunne ikke indlæses.';});
