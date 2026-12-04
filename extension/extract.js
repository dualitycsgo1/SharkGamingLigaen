/* Only visible DOM labels are read. No private page state, cookies or room controls. */
function extractDraft(doc,href) {
 const url=new URL(href),room=url.pathname.match(/^\/draft\/([\w-]+)$/)?.[1];
 const visible=selector=>Array.from(doc.querySelectorAll(selector)).find(e=>e.getClientRects().length);
 const blue=visible('#blue-team-name'),red=visible('#red-team-name');
 if(!room||!blue||!red)return null;
 const data={team1:blue.textContent.trim(),team2:red.textContent.trim(),phase:visible('#step-name')?.textContent.trim()||'PICK / BAN'};
 for(const side of ['blue','red'])for(const kind of ['pick','ban']){
  const values=[];
  for(let i=1;i<=5;i++){
   // Mobile layout groups bans 4–5 before 1–3; use explicit numbered test IDs.
   let el=visible(`[data-testid="mobile-${side}-${kind}-${i}"]`)||visible(`#${side}-${kind}-${i}`);
   if(!el&&kind==='ban')el=Array.from(doc.querySelectorAll(`[id="${side}-ban"]`)).filter(e=>e.getClientRects().length)[i-1];
   if(!el)return null; // Layout changed: freeze, never send a fabricated empty draft.
   const img=el.querySelector('img');
   let label=el.getAttribute('aria-label')||el.getAttribute('title')||img?.getAttribute('alt')||'';
   const content=el.textContent?.trim()||'';
   if(/^empty slot/i.test(label)||/^Empty slot(?:None)?$/i.test(content)){values.push('');continue;}
   if(kind==='pick'&&(!label||label==='Pick'))label=content;
   if(kind==='ban'&&(!label||label==='Ban')){
    const id=img?.getAttribute('src')?.match(/\/champions\/(\d+)-\d+\.webp/)?.[1];
    label=typeof SHARK_CHAMPIONS!=='undefined'?SHARK_CHAMPIONS[id]:'';
   }
   if(!label||['Pick','Ban','None'].includes(label))return null;
   values.push(label.trim());
  }
  data[side+(kind==='pick'?'Picks':'Bans')]=values;
 }
 return {room,game:Number(url.searchParams.get('game')||1),data};
}
if(typeof module!=='undefined')module.exports={extractDraft};
