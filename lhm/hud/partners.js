const partners=[
 {id:'esport-danmark',name:'Esport Danmark',image:'assets/partners/esport-danmark.webp'},
 {id:'shark-ligaen',name:'Shark Gaming Ligaen',image:'assets/liga-white.svg'},
 {id:'esportligaen',name:'Esportligaen',image:'assets/partners/esportligaen.png'}
];
export const partnerDuration=9000;

// Every logo stays mounted. Only its active class changes, so live game updates
// cannot restart image decoding or the crossfade. Wall time also works in replays.
export function renderPartners({now=Date.now()}={}){
 const index=Math.floor(Math.max(0,Number.isFinite(now)?now:0)/partnerDuration)%partners.length;
 return `<aside class="partners" data-key="partners" aria-label="Ligaens partnere"><div class="partners__texture" aria-hidden="true"></div><div class="partners__logos" data-key="logos">${partners.map((partner,i)=>`<div class="partners__slide partners__slide--${partner.id}${i===index?' is-active':''}" data-key="partner:${partner.id}" aria-hidden="${i!==index}"><img src="${partner.image}" alt="${partner.name}" data-key="logo:${partner.id}"></div>`).join('')}</div><div class="partners__footer" data-key="footer"><div class="partners__indicators" aria-hidden="true">${partners.map((partner,i)=>`<i class="${i===index?'is-active':''}" data-key="indicator:${partner.id}"></i>`).join('')}</div></div></aside>`;
}
