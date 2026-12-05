import {objectiveIcon} from './objectives.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={baron:'BARON',dragon:'DRAGON',elder:'ELDER',herald:'HERALD',grubs:'GRUBS'};
const valid=timer=>timer?.status==='countdown'&&Number.isFinite(timer.seconds)&&timer.seconds>0;
const clock=seconds=>`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;

// Two fixed wings: the next available top-side spawn, plus Dragon / Elder.
// Nodes keep their keys through clock updates; only the text changes each second.
export function renderObjectiveTimers(timers=[]){
 if(!Array.isArray(timers)||!timers.length)return '';
 const top=timers.filter(timer=>['baron','herald','grubs'].includes(timer.kind));
 const nextTop=top.filter(valid).sort((a,b)=>a.seconds-b.seconds)[0]||top.find(timer=>timer.kind==='baron');
 const dragon=timers.find(timer=>['dragon','elder'].includes(timer.kind));
 const wing=(timer,side)=>{
  if(!timer)return '';
  const known=valid(timer),seconds=known?Math.ceil(timer.seconds):null;
  const kind=Object.hasOwn(labels,timer.kind)?timer.kind:'dragon';
  const label=timer.label==='ELDER'?'ELDER':labels[kind];
  const detail=known?(timer.source==='schedule'?'FIRST SPAWN':'NEXT SPAWN'):'AFVENTER DATA';
  const value=known?clock(seconds):'—';
  return `<aside class="objective-timer objective-timer--${side}${known&&seconds<=30?' is-soon':''}${known?'':' is-unknown'}" data-key="objective-timer-${side}" aria-label="${label}: ${value}" title="${esc(timer.source==='schedule'?'Første spawn · Summoner’s Rift 2026':'Spawn-tidspunkt fra LHM')}"><span class="objective-timer__icon" data-key="icon">${objectiveIcon(timer.icon||kind)}</span><div class="objective-timer__copy" data-key="copy"><span class="objective-timer__label" data-key="label">${label}</span><strong data-key="time">${value}</strong><span class="objective-timer__detail" data-key="detail">${detail}</span></div></aside>`;
 };
 return `<div class="objective-timers" data-key="objective-timers">${wing(nextTop,'top')}${wing(dragon,'dragon')}</div>`;
}
