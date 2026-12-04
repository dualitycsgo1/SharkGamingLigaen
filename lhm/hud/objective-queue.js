import {OBJECTIVE_DURATION_MS} from './objective-timing.js';

const sides=['blue','red'];

export function createObjectiveQueue({onChange=()=>{},setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const channels=Object.fromEntries(sides.map(side=>[side,{active:null,pending:[],timer:null,generation:0}]));

 function advance(channel){
  channel.active=channel.pending.shift()||null;
  if(!channel.active)return;
  const generation=++channel.generation;
  channel.timer=setTimer(()=>{
   // A cleared timeout may already have reached the event loop. It must not
   // expire a later event, restart a queue, or notify a hidden/reset HUD.
   if(generation!==channel.generation)return;
   channel.timer=null;
   advance(channel);
   onChange();
  },OBJECTIVE_DURATION_MS);
 }

 function queued(id){
  return sides.some(side=>channels[side].active?.id===id||channels[side].pending.some(event=>event.id===id));
 }

 return {
  enqueue(events){
   if(!Array.isArray(events))return;
   for(const event of events){
    if(!event||!sides.includes(event.side)||typeof event.id!=='string'||!event.id||queued(event.id))continue;
    const channel=channels[event.side];
    // Keep the existing FIFO order when the bounded waiting queue is full.
    if(channel.active&&channel.pending.length>=3)continue;
    channel.pending.push({...event});
    if(!channel.active)advance(channel);
   }
  },
  getActive(){return sides.map(side=>channels[side].active).filter(Boolean);},
  clearPending(){for(const side of sides)channels[side].pending=[];},
  clear(){
   for(const side of sides){
    const channel=channels[side],timer=channel.timer;
    channel.generation++;
    channel.active=null;channel.pending=[];channel.timer=null;
    if(timer!==null)clearTimer(timer);
   }
  }
 };
}
