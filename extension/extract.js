/* Only visible DOM labels are read. No private page state, cookies or room controls. */
function extractDraft(doc,href) {
 const url=new URL(href),room=url.pathname.match(/^\/draft\/([\w-]+)$/)?.[1];
 const visible=selector=>Array.from(doc.querySelectorAll(selector)).find(e=>e.getClientRects().length);
 const blue=visible('#blue-team-name'),red=visible('#red-team-name');
 if(!room||!blue||!red)return null;
 const data={team1:blue.textContent.trim(),team2:red.textContent.trim(),phase:visible('#step-name')?.textContent.trim()||'PICK / BAN'};
 const active=[];
 for(const side of ['blue','red'])for(const kind of ['pick','ban']){
  const values=[],locks=[];
  for(let i=1;i<=5;i++){
   // Mobile layout groups bans 4–5 before 1–3; use explicit numbered test IDs.
   let el=visible(`[data-testid="mobile-${side}-${kind}-${i}"]`)||visible(`#${side}-${kind}-${i}`);
   if(!el&&kind==='ban')el=Array.from(doc.querySelectorAll(`[id="${side}-ban"]`)).filter(e=>e.getClientRects().length)[i-1];
   if(!el)return null; // Layout changed: freeze, never send a fabricated empty draft.
   // Drafter's default, mobile and stream layouts expose the active slot as a
   // visible pulse. Do not infer the acting team from translated phase text.
   const pulse=el.querySelector(`.pulse-animation-${side}, .stream-active-slot-pulse`);
   const focused=!!pulse&&pulse.getClientRects().length>0;
   if(focused)active.push({side,action:kind,slot:i-1});
   const img=el.querySelector('img');
   let label=el.getAttribute('aria-label')||el.getAttribute('title')||img?.getAttribute('alt')||'';
   const content=el.textContent?.trim()||'';
   if(/^empty slot/i.test(label)||/^Empty slot(?:None)?$/i.test(content)){values.push('');locks.push(false);continue;}
   if(kind==='pick'&&(!label||label==='Pick'))label=content;
   if(kind==='ban'&&(!label||label==='Ban')){
    const id=img?.getAttribute('src')?.match(/\/champions\/(\d+)-\d+\.webp/)?.[1];
    label=typeof SHARK_CHAMPIONS!=='undefined'?SHARK_CHAMPIONS[id]:'';
   }
   if(!label||['Pick','Ban','None'].includes(label))return null;
   values.push(label.trim());
   // This persistent image class is set by Drafter after focus leaves a picked
   // champion. A nonempty hover or an older/mobile layout is not lock evidence.
   const locked=el.querySelector('img.pick-lock-image');
   locks.push(focused?false:locked&&locked.getClientRects().length>0?true:null);
  }
  data[side+(kind==='pick'?'Picks':'Bans')]=values;
  if(kind==='pick')data[side+'PickLocks']=locks;
 }
 const timer=visible('#timer')?.textContent.trim()||'';
 const remaining=/^\d{1,3}$/.test(timer)?Number(timer):null;
 data.draftClock=active.length===1&&remaining!==null&&remaining<=600?{...active[0],remaining}:null;
 return {room,game:Number(url.searchParams.get('game')||1),data};
}
if(typeof module!=='undefined')module.exports={extractDraft};
