// Runs only on an explicitly permitted control-server origin.
if(!globalThis.sharkControlLinked){
 globalThis.sharkControlLinked=true;
 window.addEventListener('message',async event=>{
  if(event.source!==window||event.origin!==location.origin||event.data?.type!=='shark:configure')return;
  if(!document.querySelector('script[src="/control.js"]'))return;
  const {key,nonce}=event.data;if(typeof key!=='string'||typeof nonce!=='string')return;
  try{const result=await chrome.runtime.sendMessage({type:'configure-control',key});window.postMessage({type:'shark:configured',nonce,...result},location.origin);}
  catch{window.postMessage({type:'shark:configured',nonce,ok:false,error:'Genindlæs Draft Bridge og kontrolpanelet.'},location.origin);}
 });
}
