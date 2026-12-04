// Keep at most one replacement snapshot while the socket drains. The frame
// whose write() returned false is already buffered and must not be sent twice.
export function createSseClient(res,{onClose=()=>{},stallTimeoutMs=15000}={}){
 let closed=false,blocked=false,pending=null,timer=null;
 function cleanup(){
  if(closed)return false;
  closed=true;pending=null;clearTimeout(timer);timer=null;
  res.off('drain',drain);res.off('close',disconnected);res.off('error',failed);onClose();return true;
 }
 function close(destroy=blocked){
  if(!cleanup())return;
  if(destroy)res.destroy();else res.end();
 }
 function disconnected(){cleanup();}
 function failed(){close(true);}
 function write(frame){
  try{
   if(!res.write(frame)){
    blocked=true;timer=setTimeout(()=>close(true),stallTimeoutMs);timer.unref?.();
   }
  }catch{close(true);}
 }
 function drain(){
  if(closed)return;
  blocked=false;clearTimeout(timer);timer=null;
  const frame=pending;pending=null;if(frame!==null)write(frame);
 }
 function send(frame,heartbeat=false){
  if(closed)return;
  if(blocked){if(!heartbeat)pending=frame;return;}
  write(frame);
 }
 res.on('drain',drain);res.once('close',disconnected);res.once('error',failed);
 return {send:frame=>send(frame),heartbeat:frame=>send(frame,true),close};
}
