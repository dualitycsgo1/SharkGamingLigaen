const MAX_SECONDS=86400;

export function formatCountdown(seconds){
 const value=Math.min(MAX_SECONDS,Math.max(0,Math.ceil(Number(seconds)||0)));
 return `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
}

export function parseCountdownInput(value){
 const match=/^(\d{1,4}):([0-5]\d)$/.exec(String(value??'').trim());
 if(!match)throw Error('Skriv minutter:sekunder, fx 05:00. Sekunder skal være 00–59.');
 const seconds=Number(match[1])*60+Number(match[2]);
 if(seconds>MAX_SECONDS)throw Error('Tiden skal være mellem 00:00 og 1440:00 (24 timer).');
 return seconds;
}

export function countdownView(state,now){
 const source=state?.countdown||state?.program?.pause?.timer;
 if(!source)return null;
 const duration=source.duration??state?.program?.pause?.duration??0;
 const running=typeof source.endAt==='number'&&Number.isFinite(source.endAt);
 const remaining=running?Math.max(0,Math.ceil((source.endAt-now)/1000)):Math.max(0,Math.ceil(Number(source.remaining)||0));
 return {duration:Math.min(MAX_SECONDS,Math.max(0,Number(duration)||0)),remaining,running,status:remaining===0?'Udløbet':running?'Kører':'Sat på pause'};
}

// Mount once outside the scene editor: only text and button states change on SSE.
export function mountCountdownControls({root,onCommand,now=()=>Date.now()}){
 root.innerHTML=`<div class="global-countdown__heading"><div><h2 id="global-countdown-title">Global nedtælling</h2><p>Samme ur i hele produktionen · virker straks uden TAKE</p></div><div class="global-countdown__live"><output data-countdown-value aria-label="Resterende tid">--:--</output><span data-countdown-status>Forbinder…</span></div></div><div class="global-countdown__controls"><form data-countdown-form novalidate><label for="countdown-input">Minutter:sekunder<input id="countdown-input" data-countdown-input type="text" inputmode="text" autocomplete="off" spellcheck="false" maxlength="7" placeholder="05:00" aria-describedby="countdown-help countdown-feedback"></label><button type="submit" data-countdown-apply>Anvend tid</button></form><div class="global-countdown__actions" aria-label="Styr nedtællingen"><button type="button" data-countdown-command="start">Start</button><button type="button" data-countdown-command="pause">Pause</button><button type="button" data-countdown-command="reset">Nulstil</button></div></div><div class="global-countdown__details"><p id="countdown-help">00:00–1440:00 (24 timer). Anvend tid bevarer Kører/Pause.</p><p data-countdown-baseline>Nulstil sætter uret på pause og gendanner senest anvendte tid.</p></div><p id="countdown-feedback" data-countdown-feedback role="status" aria-live="polite"></p>`;
 const find=selector=>root.querySelector(selector);
 const form=find('[data-countdown-form]'),input=find('[data-countdown-input]'),apply=find('[data-countdown-apply]');
 const value=find('[data-countdown-value]'),status=find('[data-countdown-status]'),baseline=find('[data-countdown-baseline]'),feedback=find('[data-countdown-feedback]');
 const buttons=[...root.querySelectorAll('[data-countdown-command]')];
 let state=null,offset=0,connected=false,externalBusy=false,pending=false,initialized=false,edits=0;
 const message=(text='',error=false)=>{feedback.textContent=text;feedback.classList.toggle('is-error',error);};
 const tick=()=>{
  const view=countdownView(state,now()+offset),disabled=!view||!connected||externalBusy||pending;
  value.textContent=view?formatCountdown(view.remaining):'--:--';
  status.textContent=view?`${view.status}${connected?'':' · offline'}`:'Forbinder…';
  status.dataset.running=String(!!view?.running&&view.remaining>0);
  baseline.textContent=view?`Nulstil → ${formatCountdown(view.duration)} · sætter uret på pause`:'Nulstil sætter uret på pause og gendanner senest anvendte tid.';
  root.setAttribute('aria-busy',String(pending));
  apply.disabled=disabled;
  for(const button of buttons){
   const command=button.dataset.countdownCommand;
   button.disabled=disabled||(command==='start'&&(view.running||view.remaining===0))||(command==='pause'&&!view.running);
  }
 };
 const send=async(command,seconds)=>{
  if(pending||externalBusy)return;
  if(!connected||!state){message('Ingen serverforbindelse. Vent på forbindelsen, og prøv igen.',true);return;}
  const submittedEdits=edits;
  pending=true;message();input.removeAttribute('aria-invalid');tick();
  try{
   const accepted=await onCommand({command,...(command==='set'?{seconds}:{})});
   if(accepted===false)throw Error('Ændringen blev ikke bekræftet. Kontrollér den viste tid, og prøv igen.');
   if(command==='set'){
    if(edits===submittedEdits)input.value=formatCountdown(seconds);
    message(edits===submittedEdits?'Tiden er anvendt.': 'Tiden er anvendt. Din nye indtastning er ikke anvendt endnu.');
   }else message({start:'Nedtællingen er startet.',pause:'Nedtællingen er sat på pause.',reset:'Nedtællingen er nulstillet og sat på pause.'}[command]);
  }catch(cause){
   message(cause instanceof TypeError?'Kunne ikke kontakte serveren. Ændringen er ikke bekræftet; kontrollér den viste tid, og prøv igen.':cause?.message||'Ændringen blev ikke bekræftet. Prøv igen.',true);
  }finally{pending=false;tick();}
 };
 form.onsubmit=event=>{
  event.preventDefault();if(pending||externalBusy)return;
  let seconds;
  try{seconds=parseCountdownInput(input.value);}catch(cause){message(cause.message,true);input.setAttribute('aria-invalid','true');input.focus();return;}
  return send('set',seconds);
 };
 input.oninput=()=>{edits++;input.removeAttribute('aria-invalid');message();};
 for(const button of buttons)button.onclick=()=>send(button.dataset.countdownCommand);
 tick();
 return {
  update(next){
   state=next;
   if(typeof next?.serverTime==='number'&&Number.isFinite(next.serverTime))offset=next.serverTime-now();
   const view=countdownView(next,now()+offset);
   if(!initialized&&view){if(edits===0)input.value=formatCountdown(view.duration);initialized=true;}
   tick();
  },
  setAvailability({connected:nextConnected,busy=false}){connected=!!nextConnected;externalBusy=!!busy;tick();},
  tick
 };
}
