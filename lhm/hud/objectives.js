import {teamStats,dragonTypes} from './model.js';
import {OBJECTIVE_DURATION_MS} from './objective-timing.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const types=new Set(['infernal','mountain','ocean','cloud','hextech','chemtech','elder']);
const icons={dragons:'dragon',barons:'baron',heralds:'herald',grubs:'grubs',towers:'tower',gold:'gold',kills:'kills'};
const labels={dragons:'Drakes',barons:'Barons',heralds:'Heralds',grubs:'Void grubs',towers:'Towers'};
export function objectiveIcon(kind,extra=''){
 const name=types.has(kind)?kind:icons[kind]||'dragon';
 return `<img class="objective-icon ${extra}" src="assets/objectives/${name}.png" alt="" aria-hidden="true">`;
}
const count=value=>value===null?'—':Math.floor(value);
const flash=event=>event?`<i class="objective-flash" data-key="flash-${esc(event.id)}" aria-hidden="true"></i>`:'';

export function renderObjectives(statistics,side,event){
 const stats=teamStats(statistics,side),dragons=dragonTypes(statistics,side);
 // OCR can report a phantom icon even while the independent numeric count is 0.
 // Only identify drake types when the list agrees with the actual team count.
 const confirmed=stats.dragons!==null&&dragons.length===stats.dragons?dragons:[];
 const recent=confirmed.map((type,index)=>({type,index})).slice(-4);
 const tokens=recent.map(({type,index})=>`<span class="dragon-token ${types.has(type)?type:'unknown'}" data-key="${side}-dragon-${index}-${esc(type)}" title="${esc(types.has(type)?type+' drake':'Drake')}">${objectiveIcon(type)}</span>`).join('');
 const vacancies=Array.from({length:Math.max(0,4-recent.length)},(_,i)=>`<span class="dragon-slot" data-key="${side}-empty-dragon-${i}" aria-hidden="true"></span>`).join('');
 const item=kind=>`<div class="objective-stat ${stats[kind]>0?'claimed':''}" data-key="${side}-${kind}" title="${labels[kind]}" aria-label="${labels[kind]}: ${count(stats[kind])}">${objectiveIcon(kind)}<b>${count(stats[kind])}</b>${flash(event?.kind===kind?event:null)}</div>`;
 return `<div class="objectives ${side}" data-key="${side}-objectives"><div class="dragon-rack" data-key="${side}-dragons" title="Drakes" aria-label="Drakes: ${count(stats.dragons)}"><div class="dragon-total">${objectiveIcon('dragons')}<b>${count(stats.dragons)}</b></div><div class="dragon-history">${tokens}${vacancies}</div>${flash(event?.kind==='dragons'?event:null)}</div><span class="objective-divider" aria-hidden="true"></span>${item('barons')}${item('heralds')}${stats.grubs!==null?item('grubs'):''}</div>`;
}

export function renderObjectiveEvent(event,context){
 if(!event||!['blue','red'].includes(event.side)||!labels[event.kind])return '';
 const team=context[event.side],type=types.has(event.dragonType)?event.dragonType:null;
 const title=event.kind==='dragons'?`${type?type.toUpperCase()+' ':''}DRAKE`:({barons:'BARON NASHOR',heralds:'RIFT HERALD',grubs:'VOID GRUBS',towers:'TOWER'})[event.kind];
 const action=event.kind==='towers'?'DESTROYED':'SECURED';
 return `<aside class="objective-event ${event.side}" data-key="event-${esc(event.id)}" style="--objective-duration:${OBJECTIVE_DURATION_MS}ms" role="status"><div class="event-emblem">${objectiveIcon(type||event.kind)}</div><div class="event-copy"><span class="event-team">${esc(team.short||team.name)}<i></i>${action}</span><strong>${title}</strong><span class="event-detail">${event.kind==='grubs'&&event.delta>1?'+'+count(event.delta)+' · ':''}${count(event.count)} ${labels[event.kind].toUpperCase()} TOTAL</span></div><div class="event-rule" aria-hidden="true"></div></aside>`;
}

export function renderObjectiveEvents(events,context){
 // Fixed parents prevent a still-active red announcement from being moved in
 // the DOM when the blue announcement enters/exits (and vice versa).
 return `<div class="objective-events" data-key="objective-events">${['blue','red'].map(side=>`<div class="objective-channel" data-key="objective-channel-${side}">${renderObjectiveEvent(events.find(event=>event.side===side),context)}</div>`).join('')}</div>`;
}

export function renderObjectiveFlash(event){return flash(event);}
