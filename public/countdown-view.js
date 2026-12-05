export function globalCountdown(state){
 return state.countdown??state.program?.pause?.timer??{remaining:600,endAt:null};
}
export function countdownSeconds(timer,now=Date.now()){
 const seconds=timer?.endAt===null?timer.remaining:(timer?.endAt-now)/1000;
 return Number.isFinite(seconds)?Math.max(0,Math.ceil(seconds)):0;
}
export function countdownText(seconds){
 seconds=Math.max(0,Math.ceil(seconds));
 return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}
// Only clock values are volatile; fixture times must still trigger a render.
export function stableCountdownHTML(html){
 return html.replace(/(<(?:strong|div)\b[^>]* data-countdown-value>)[^<]*(<\/(?:strong|div)>)/g,'$1COUNTDOWN$2');
}
