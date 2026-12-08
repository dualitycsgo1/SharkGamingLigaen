export const draftLockDuration=720;
const reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;

// The web server's SSE may stay connected while its upstream bridge is absent.
// Compare actual bridge observations, not the output's heartbeat timestamp.
export function createDraftObservationGate({maxAge=5000}={}){
 let previous=null,wasActive=false;
 return {reset(){previous=null;wasActive=false;},update({observedAt,now,connected=true}={}){
  const active=connected&&Number.isFinite(observedAt)&&observedAt>0&&Number.isFinite(now)&&now>=observedAt&&now-observedAt<=maxAge;
  const baseline=!!active&&(!wasActive||previous===null||observedAt<previous||observedAt-previous>maxAge);
  if(active)previous=observedAt;wasActive=!!active;
  return {active:!!active,baseline};
 }};
}

// Only an explicitly confirmed lock is an event. Initial/reconnected snapshots,
// repeated frames, slot trades and unknown hover state never replay old locks.
export function createDraftLockTracker(){
 let previous=null,previousScope=null,seen=new Set();
 const reset=()=>{previous=null;previousScope=null;seen.clear();};
 return {reset,update(slots,{scope='',active=true}={}){
  if(!active||!Array.isArray(slots)){reset();return [];}
  const next=new Map();
  for(const slot of slots){
   if(!slot||typeof slot.key!=='string'||!slot.key||next.has(slot.key)){reset();return [];}
   next.set(slot.key,{champion:typeof slot.champion==='string'?slot.champion.trim():'',locked:slot.locked===true?true:slot.locked===false?false:null});
  }
  const baseline=!previous||scope!==previousScope;
  if(baseline)seen.clear();
  const changed=[];
  for(const [key,current]of next){
   if(!current.champion||current.locked!==true)continue;
   const before=previous?.get(key);
   if(!baseline&&before&&!seen.has(current.champion)&&(!before.champion||before.champion!==current.champion||before.locked===false))changed.push(key);
   seen.add(current.champion);
  }
  // An explicitly empty draft is a new selection sequence in the same game.
  if(next.size&&[...next.values()].every(slot=>!slot.champion))seen.clear();
  previous=next;previousScope=scope;return changed;
 }};
}

export function createDraftLockMotion(root,{reducedMotion=reduced}={}){
 const tracker=createDraftLockTracker(),running=new Map();
 let previousScope=null;
 const cancel=slot=>{for(const animation of running.get(slot)?.animations||[])animation.cancel();running.delete(slot);};
 return {
  reset(){tracker.reset();previousScope=null;for(const slot of [...running.keys()])cancel(slot);},
  update({scope='',active=true}={}){
   if(scope!==previousScope){for(const slot of [...running.keys()])cancel(slot);previousScope=scope;}
   const nodes=new Map();
   const slots=[...root.querySelectorAll('[data-draft-slot]')].map(node=>{
    const key=node.getAttribute('data-draft-slot'),locked=node.getAttribute('data-draft-locked');nodes.set(key,node);
    return {key,champion:node.getAttribute('data-draft-champion'),locked:locked==='true'?true:locked==='false'?false:null};
   });
   for(const [slot,record]of running)if(nodes.get(slot.getAttribute('data-draft-slot'))!==slot||slot.getAttribute('data-draft-champion')!==record.champion||slot.getAttribute('data-draft-locked')!=='true')cancel(slot);
   const keys=tracker.update(slots,{scope,active});
   if(!active||reducedMotion()){for(const slot of [...running.keys()])cancel(slot);return keys;}
   for(const key of keys){
    const slot=nodes.get(key);if(!slot)continue;cancel(slot);
    const animations=[];
    const animate=(selector,frames,options={})=>{
     const node=slot.querySelector(selector);if(typeof node?.animate!=='function')return;
     animations.push(node.animate(frames,{duration:draftLockDuration,easing:'cubic-bezier(.16,1,.3,1)',...options}));
    };
    animate('[data-draft-portrait]',[{transform:'scale(1.09)',filter:'brightness(1.45)'},{transform:'scale(1)',filter:'brightness(1)'}]);
    animate('.draft-lock-sweep',[{transform:'translateX(-150%) skewX(-18deg)',opacity:0},{opacity:.8,offset:.18},{transform:'translateX(220%) skewX(-18deg)',opacity:0}],{easing:'cubic-bezier(.2,.65,.3,1)'});
    animate('.draft-lock-accent',[{opacity:0},{opacity:1,offset:.15},{opacity:.55,offset:.55},{opacity:0}]);
    const record={animations,champion:slot.getAttribute('data-draft-champion')};running.set(slot,record);
    Promise.all(animations.map(animation=>animation.finished.catch(()=>{}))).then(()=>{if(running.get(slot)===record)running.delete(slot);});
   }
   return keys;
  }
 };
}

function compatible(current,next){
 if(!current||current.nodeType!==next.nodeType||current.nodeName!==next.nodeName)return false;
 if(current.nodeType!==1)return true;
 if(current.namespaceURI!==next.namespaceURI)return false;
 if(current.localName==='img'&&current.getAttribute('src')!==next.getAttribute('src'))return false;
 return ['id','data-key'].every(key=>current.getAttribute(key)===next.getAttribute(key));
}
function patchNode(current,next){
 if(current.nodeType!==1){if(current.nodeValue!==next.nodeValue)current.nodeValue=next.nodeValue;return;}
 for(const attribute of [...current.attributes])if(!next.hasAttribute(attribute.name))current.removeAttribute(attribute.name);
 for(const attribute of [...next.attributes])if(current.getAttribute(attribute.name)!==attribute.value)current.setAttribute(attribute.name,attribute.value);
 patchDraftChildren(current,next);
}
// Keep decoded portraits and running animation targets when phase/timer/score
// text changes. A different champion replaces only that champion's image.
export function patchDraftChildren(current,next){
 let cursor=current.firstChild;
 for(const desired of [...next.childNodes]){
  let node=cursor;
  if(!compatible(node,desired)){
   node=cursor?.nextSibling;while(node&&!compatible(node,desired))node=node.nextSibling;
   if(node)current.insertBefore(node,cursor);
   else{node=desired.cloneNode(true);current.insertBefore(node,cursor);}
  }
  patchNode(node,desired);cursor=node.nextSibling;
 }
 while(cursor){const obsolete=cursor;cursor=cursor.nextSibling;obsolete.remove();}
}
export function patchDraftHTML(root,html){
 const template=root.ownerDocument.createElement('template');template.innerHTML=html;
 patchDraftChildren(root,template.content);
}
