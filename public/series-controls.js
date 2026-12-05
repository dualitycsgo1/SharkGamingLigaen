import {renderSideControls,sideSwapPayload} from './side-controls.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const count=value=>Number.isSafeInteger(value)&&value>=0?value:0;
const text=value=>typeof value==='string'?value:'';
let ownerSequence=0;

export function parseSeriesFormat(value){
 const match=/^BO([135])$/i.exec(text(value).trim());
 if(!match)return null;
 const bestOf=Number(match[1]);
 return {format:'BO'+bestOf,bestOf,winsNeeded:(bestOf+1)/2};
}
export function seriesFormatLabel(value){
 const format=parseSeriesFormat(value);
 return format?`${format.format} · først til ${format.winsNeeded} ${format.winsNeeded===1?'sejr':'sejre'}`:'';
}
export function renderSetupFormat(match,manualFormat=''){
 if(!match)return '<p class="setup-format-hint">Vælg en kamp for at se serieformatet.</p>';
 const format=parseSeriesFormat(match.format);
 if(format)return `<div class="setup-format"><span>Format fra arket</span><strong>${seriesFormatLabel(format.format)}</strong></div>`;
 const reason=text(match.format).trim()?`Arkets format “${esc(match.format)}” kan ikke bruges.`:'Serieformatet mangler i arket.';
 return `<div class="setup-format setup-format--missing"><p>${reason} Vælg format, før du fortsætter.</p><label>Serieformat<select name="format" required><option value="">Vælg format…</option>${['BO1','BO3','BO5'].map(value=>`<option value="${value}" ${value===manualFormat?'selected':''}>${seriesFormatLabel(value)}</option>`).join('')}</select></label></div>`;
}

export function seriesView(state){
 const setup=state?.setup;if(!setup)return null;
 const series=record(setup.series)?setup.series:null;
 const format=parseSeriesFormat(series?.format||setup.format||setup.lol?.format);
 const sources=[setup.lol?.blue,setup.lol?.red].filter(record);
 const ids=series?.teamIds||sources.map(team=>team.id);
 if(!format||!Array.isArray(ids)||ids.length!==2||ids[0]===ids[1]||ids.some(id=>typeof id!=='string'||!id||!sources.some(team=>team.id===id)))return null;
 const teams=ids.map(id=>({...sources.find(team=>team.id===id),id}));
 const scores=Object.fromEntries(teams.map(team=>[team.id,count(series?series.baseScores?.[team.id]:team.score)]));
 const baseGames=series?count(series.baseGames):Object.values(scores).reduce((a,b)=>a+b,0);
 const results={};
 if(record(series?.results))for(const [key,winner]of Object.entries(series.results)){
  const game=Number(key);
  if(Number.isInteger(game)&&game>baseGames&&game<=format.bestOf&&ids.includes(winner))results[game]=winner;
 }
 let winnerTeamId=ids.find(id=>scores[id]>=format.winsNeeded)||null;
 let decidedGame=winnerTeamId?baseGames:null;
 for(const [game,winner]of Object.entries(results).sort((a,b)=>Number(a[0])-Number(b[0]))){
  scores[winner]++;
  if(!winnerTeamId&&scores[winner]>=format.winsNeeded){winnerTeamId=winner;decidedGame=Number(game);}
 }
 const requested=setup.lol?.game??setup.game;
 const game=Number.isInteger(requested)&&requested>=1&&requested<=format.bestOf?requested:1;
 return {...format,teams:teams.map(team=>({...team,score:scores[team.id]})),baseGames,results,game,winnerTeamId,decidedGame,completed:!!winnerTeamId,formatSource:series?.formatSource||setup.formatSource||'sheet',legacy:!series};
}
const teamLogo=team=>typeof team.logo==='string'&&/^\/assets\/teams\/[\w.-]+\.(?:png|jpg|webp|svg)$/.test(team.logo)?`<img src="${esc(team.logo)}" alt="">`:'';

export function renderSeriesControls(state,{busy=false,error=''}={}){
 if(!state?.setup)return '';
 const view=seriesView(state);
 if(!view)return '<section class="series-controls"><h3>Serie &amp; game-resultat</h3><p>Vælg kamp og serieformat i Setup for at registrere game-vindere.</p></section>';
 const {teams,game,results,baseGames,completed,decidedGame}=view;
 const winner=teams.find(team=>team.id===results[game]);
 const seriesWinner=teams.find(team=>team.id===view.winnerTeamId);
 const imported=game<=baseGames,closed=completed&&game>decidedGame;
 const disabled=busy||imported||closed;
 const status=imported?`Game ${game} indgår i den overførte seriescore og kan ikke ændres her.`:winner?`Registreret: ${winner.name} vandt game ${game}.`:closed?'Serien er afgjort. Vælg et tidligere game for at rette resultatet.':`Ingen vinder registreret for game ${game}.`;
 const gameLabel=number=>{
  const won=teams.find(team=>team.id===results[number]);
  return `Game ${number}${number<=baseGames?' · overført':won?' · '+won.name:''}`;
 };
 return `<section class="series-controls" aria-label="Serie og game-resultat" aria-busy="${busy}">
  <div class="series-controls__heading"><div><h3>Serie &amp; game-resultat</h3><p>Seriescore opdateres straks i HUD’en. Kræver ikke TAKE.</p></div><div class="series-controls__format"><strong>${view.format}</strong><span>Først til ${view.winsNeeded} ${view.winsNeeded===1?'sejr':'sejre'}</span><small>${view.formatSource==='manual'?'Valgt i Setup':'Format fra arket'}</small></div></div>
  ${completed?`<div class="series-controls__complete" role="status">${esc(seriesWinner.name)} har vundet serien <strong>${teams[0].score}–${teams[1].score}</strong>.</div>`:''}
  ${renderSideControls(state,{busy})}
  <div class="series-controls__gamebar"><label>Aktuelt game<select data-series-game ${busy?'disabled':''}>${Array.from({length:view.bestOf},(_,i)=>i+1).map(number=>`<option value="${number}" ${number===game?'selected':''} ${completed&&number>decidedGame?'disabled':''}>${esc(gameLabel(number))}</option>`).join('')}</select></label><div class="series-controls__games" aria-label="Seriens games">${Array.from({length:view.bestOf},(_,i)=>i+1).map(number=>`<span class="series-controls__game${number===game?' is-current':''}${results[number]?' is-recorded':''}${number<=baseGames?' is-imported':''}" title="${esc(gameLabel(number))}" ${number===game?'aria-current="true"':''}>${number<=baseGames?'↗':results[number]?'✓':'·'} <b>G${number}</b></span>`).join('')}</div>${winner&&game<view.bestOf?`<button type="button" data-series-next="${game+1}" ${busy||completed?'disabled':''}>Gå til game ${game+1} →</button>`:''}</div>
  <div class="series-controls__teams">${teams.map((team,index)=>`<article class="series-controls__team${winner?.id===team.id?' is-winner':''}" data-series-team="${esc(team.id)}"><div class="series-controls__identity">${teamLogo(team)}<div><strong>${esc(team.name)}</strong><span>${Array.from({length:view.winsNeeded},(_,i)=>`<i class="${i<team.score?'is-won':''}" aria-hidden="true"></i>`).join('')}</span></div><b class="series-controls__score" aria-label="${team.score} game-sejre">${team.score}</b></div><button type="button" data-series-winner="${esc(team.id)}" aria-pressed="${winner?.id===team.id}" ${disabled||winner?.id===team.id?'disabled':''}>${winner?.id===team.id?'✓ ':''}${esc(team.name)} vandt game ${game}</button>${winner?.id===team.id?'<small>Bekræftet vinder</small>':''}</article>`).join('')}</div>
  <div class="series-controls__result"><p role="status">${esc(busy?'Gemmer…':status)}</p>${winner&&!imported?`<button type="button" class="series-controls__undo" data-series-undo ${busy?'disabled':''}>Fortryd registrering af game ${game}</button>`:''}</div>
  <p class="series-controls__note">${imported?'Overførte sejre kommer fra den tidligere stilling. ':''}Game skifter først, når du vælger det. En registreret vinder kan rettes med det andet holds knap eller fortrydes.</p>
  <p class="series-controls__error" role="alert">${esc(error)}</p>
 </section>`;
}

export function mountSeriesControls({root,state,getState=()=>state,action,notice=()=>{}}){
 const owner=String(++ownerSequence);root.dataset.seriesOwner=owner;
 let snapshot=state,busy=false,error='';
 const current=()=>root.isConnected&&root.dataset.seriesOwner===owner;
 const render=()=>{
  if(!current())return;
  root.innerHTML=renderSeriesControls(snapshot,{busy,error});
  const view=seriesView(snapshot);if(!view)return;
  root.querySelectorAll('[data-series-winner]').forEach(button=>{button.onclick=()=>run('series-result',{game:view.game,winnerTeamId:button.dataset.seriesWinner});});
  const select=root.querySelector('[data-series-game]');
  if(select)select.onchange=event=>{event.stopPropagation();run('series-game',{game:Number(select.value)});};
  const next=root.querySelector('[data-series-next]');if(next)next.onclick=()=>run('series-game',{game:Number(next.dataset.seriesNext)});
  const undo=root.querySelector('[data-series-undo]');if(undo)undo.onclick=()=>run('series-result',{game:view.game,winnerTeamId:null});
  const swap=root.querySelector('[data-swap-sides]');if(swap)swap.onclick=()=>run('stage',()=>sideSwapPayload(getState()));
 };
 const run=async(type,payload)=>{
  if(busy||!current())return;
  busy=true;error='';render();
  try{
   const saved=await action(type,typeof payload==='function'?payload():payload);
   if(saved)snapshot=getState();
   else error='Ændringen blev ikke gemt. Se beskeden øverst, og prøv igen.';
  }catch(cause){error=cause?.message||'Ændringen kunne ikke gemmes.';notice(error);}
  finally{busy=false;render();}
 };
 // A series control may be mounted beside an editor form; changing game is not
 // an unsaved preview edit and must not trigger the form's dirty-state handler.
 root.oninput=event=>event.stopPropagation();
 render();
 return {update(next){snapshot=next;render();}};
}
