// HTTP replies can arrive after a newer SSE update. Never roll the controller
// back, but accept same-revision heartbeats because worker status is separate.
export function mergeControllerState(current,next){
 if(current&&next.revision<current.revision)return current;
 return {...next,worker:next.worker||current?.worker};
}
