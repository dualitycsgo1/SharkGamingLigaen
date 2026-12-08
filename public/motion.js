// Staggered broadcast entrances. Live values never restart the entire sequence.
export function enterGraphic(root){
 if(!root||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const groups=[
  ['.broadcast-header,.overlay-heading,.draft-topline',0,420,0,'0 -16px'],
  ['.hero-team .club-logo,.lineup-identity .club-logo,.interview-emblem .club-logo',90,650,80,'0 32px'],
  ['.hero-team h2,.lineup-identity h2,.broadcast-title h1,.interview-player h2',140,500,60,'0 25px'],
  ['.match-versus,.fixture-date,.hero-team p,.interview-player .roster-role',280,480,55,'0 16px'],
  ['.table-row,.today-match',160,480,44,'-38px 0'],
  ['.projection-identity,.projection-row',180,560,65,'0 22px'],
  ['.roster-player,.draft-slot',180,620,42,'0 38px'],
  ['.draft-bans,.broadcast-footer,.roster-source',400,400,0,'0 12px']
 ];
 for(const [selector,delay,duration,stagger,translate] of groups){root.querySelectorAll(selector).forEach((el,i)=>el.animate([{opacity:0,translate,filter:'blur(3px)'},{opacity:1,translate:'0 0',filter:'blur(0px)'}],{duration,delay:delay+i*stagger,easing:'cubic-bezier(.18,.78,.26,1)',fill:'backwards'}));}
}
