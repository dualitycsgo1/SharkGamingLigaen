function compatible(current,next){
 if(!current||current.nodeType!==next.nodeType||current.nodeName!==next.nodeName)return false;
 if(current.nodeType!==1)return true;
 if(current.namespaceURI!==next.namespaceURI)return false;
 // Keep an already decoded image when an optional sibling appears or moves.
 if(current.localName==='img'&&current.getAttribute('src')!==next.getAttribute('src'))return false;
 for(const key of ['id','data-key'])if(current.getAttribute(key)!==next.getAttribute(key))return false;
 return true;
}

function patchNode(current,next){
 if(current.nodeType!==1){
  if(current.nodeValue!==next.nodeValue)current.nodeValue=next.nodeValue;
  return;
 }
 for(const attribute of Array.from(current.attributes)){
  if(!next.hasAttribute(attribute.name))current.removeAttribute(attribute.name);
 }
 for(const attribute of next.attributes){
  if(current.getAttribute(attribute.name)!==attribute.value)current.setAttribute(attribute.name,attribute.value);
 }
 patchChildren(current,next);
}

function patchChildren(current,next){
 let cursor=current.firstChild;
 for(const desired of Array.from(next.childNodes)){
  let node=cursor;
  if(!compatible(node,desired)){
   node=cursor?.nextSibling;
   while(node&&!compatible(node,desired))node=node.nextSibling;
   if(node)current.insertBefore(node,cursor);
   else{node=desired.cloneNode(true);current.insertBefore(node,cursor);}
  }
  patchNode(node,desired);
  cursor=node.nextSibling;
 }
 while(cursor){const obsolete=cursor;cursor=cursor.nextSibling;obsolete.remove();}
}

// Reconcile only changed text/attributes while retaining decoded images and the
// scoreboard panel. Telemetry updates must neither blink nor restart transitions.
export function createHudView(root){
 const document=root.ownerDocument;
 const scene=document.createElement('div');
 scene.className='hud-scene';
 root.replaceChildren(scene);
 let sceneHTML='',mode='',scoreboard=null;

 function clearScoreboard(){
  scoreboard?.remove();
  scoreboard=null;
 }

 return function update(html){
  const template=document.createElement('template');
  template.innerHTML=html;
  const nextScoreboard=template.content.querySelector('.scoreboard');
  nextScoreboard?.remove();
  const nextMode=!html?'hidden':template.content.querySelector('.draft-board')?'draft':'game';
  const nextScene=template.innerHTML;
  if(nextMode!==mode){
   scene.replaceChildren(template.content.cloneNode(true));
   sceneHTML=nextScene;
   mode=nextMode;
  }else if(nextScene!==sceneHTML){
   patchChildren(scene,template.content);
   sceneHTML=nextScene;
  }

  // Hide-all and draft changes are immediate: never leave a game scoreboard
  // floating above a new mode or an intentionally hidden HUD.
  if(nextMode!=='game'){
   clearScoreboard();
   return;
  }
  if(nextScoreboard){
   if(!scoreboard){
    scoreboard=nextScoreboard;
    scoreboard.setAttribute('aria-hidden','true');
    root.append(scoreboard);
    // Establish the hidden style before requesting the first entrance.
    scoreboard.getBoundingClientRect();
   }else if(scoreboard.innerHTML!==nextScoreboard.innerHTML){
    patchChildren(scoreboard,nextScoreboard);
   }
   if(scoreboard.getAttribute('aria-hidden')!=='false')scoreboard.setAttribute('aria-hidden','false');
   if(!scoreboard.classList.contains('is-visible'))scoreboard.classList.add('is-visible');
  }else if(scoreboard){
   // Retaining the node also lets rapid toggles smoothly reverse a transition.
   if(scoreboard.getAttribute('aria-hidden')!=='true')scoreboard.setAttribute('aria-hidden','true');
   if(scoreboard.classList.contains('is-visible'))scoreboard.classList.remove('is-visible');
  }
 };
}
