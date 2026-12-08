import {selection} from './leagues.js';
import {lolMatchFromScene} from './lol.js';
import {reconcileSeriesStage,setSeriesResult,setSeriesGame,syncSeriesState} from './series.js';
import {applyCountdown,migrateCountdown,remainingCount,syncCountdown} from './countdown.js';
import {createDraftClock,draftPickLocks,draftObservationTime} from '../public/draft-clock.js';
export const channels = ['pause', 'studio', 'ingame', 'interview'];
export const screens = ['01-Starting-Soon.png','02-Be-Right-Back.png','05-Technical-Pause.png','03-Stream-Ending.png','04-Stream-Offline.png'];
export const banners = ['04-Powered-By-Banner.png','01-Use-Code-Lower-Third.png','02-My-PC-Square.png','03-Fullscreen-CTA.png'];
const slots = () => Array(5).fill('');
export function defaults() {
  const preview = {
    interview: {playerKey:'',player:null,players:[],league:null,matchId:''},
    pause: {screen:screens[0], team1:'Hold 1',team2:'Hold 2',info:'SHARK GAMING LIGAEN · NÆSTE KAMP',duration:600,showTimer:true,timer:{remaining:600,endAt:null}},
    studio: {team1:'Hold 1',team2:'Hold 2',score1:0,score2:0,game:1,phase:'PICK / BAN',bluePicks:slots(),redPicks:slots(),blueBans:slots(),redBans:slots(),bluePickLocks:Array(5).fill(null),redPickLocks:Array(5).fill(null),draftClock:null,draftObservedAt:0,source:'manual',room:'',follow:false},
    ingame: {enabled:true,playlist:[banners[0]],interval:20,position:'bottom-right',width:600,code:'',startedAt:0}
  };
  return {version:1,revision:0,countdown:{duration:600,remaining:600,endAt:null},preview,program:structuredClone(preview),blackout:{pause:false,studio:false,ingame:false,interview:false},lastTake:{},bridge:{receivedAt:0,room:'',data:null}};
}
function text(v,max=120) { if(typeof v!=='string'||v.length>max) throw Error('Ugyldig tekst eller for lang tekst');return v; }
function number(v,min,max) {if(!Number.isFinite(v)||v<min||v>max) throw Error('Tal uden for gyldigt interval');return v;}
function bool(v) {if(typeof v!=='boolean') throw Error('Ugyldig boolesk værdi');return v;}
export function draftFields(v,receivedAt=0) {
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Draft-data mangler');
 const out={team1:text(v.team1,60),team2:text(v.team2,60),phase:text(v.phase,80)};
 for(const field of ['bluePicks','redPicks','blueBans','redBans']) {
  if(!Array.isArray(v[field])||v[field].length!==5) throw Error('Draft kræver fem slots per side');
  out[field]=v[field].map(x=>text(x,40));
 }
 for(const side of ['blue','red'])out[side+'PickLocks']=draftPickLocks(v[side+'PickLocks'],out[side+'Picks']);
 // Only a bridge receipt stamps a clock. Manual edits/imports cannot resurrect
 // an old observation or supply their own freshness timestamp.
 out.draftClock=createDraftClock(v.draftClock,receivedAt);
 // Bridge/API imports supply a server observation time. Staging retains that
 // bounded observation; graphics edits and SSE heartbeats do not refresh it.
 out.draftObservedAt=receivedAt>0&&Number.isFinite(receivedAt)?receivedAt:draftObservationTime(v.draftObservedAt);
 return out;
}
export function validate(channel,v,previous) {
 if(!v||typeof v!=='object') throw Error('Manglende scene');
 if(channel==='interview')return {playerKey:text(v.playerKey,100),player:v.player||null,players:v.players||[],league:v.league||null,matchId:text(v.matchId,80)};
 if(channel==='pause') {
  if(!screens.includes(v.screen)) throw Error('Ukendt grafik');
  return {production:v.production||null,rotation:{enabled:!!v.rotation?.enabled,interval:number(v.rotation?.interval??14,8,60),startedAt:previous.rotation?.startedAt||Date.now()},cue:['match','standings','today','projection','lineup1','lineup2'].includes(v.cue)?v.cue:'match',selection:selection(v.selection),league:v.league||null,screen:v.screen,team1:text(v.team1,60),team2:text(v.team2,60),info:text(v.info),duration:number(v.duration,0,86400),showTimer:bool(v.showTimer),timer:previous.timer};
 }
 if(channel==='studio') return {swapSides:!!v.swapSides,production:v.production||null,graphic:['draft','lineup1','lineup2','match','clear'].includes(v.graphic)?v.graphic:'draft',selection:selection(v.selection),league:v.league||null,...draftFields(v),score1:number(v.score1,0,99),score2:number(v.score2,0,99),game:number(v.game,1,5),source:v.source==='bridge'?'bridge':'manual',room:parseRoom(v.room,true),follow:bool(v.follow)};
 if(channel==='ingame') {
  if(!Array.isArray(v.playlist)||v.playlist.length>4||!v.playlist.every(x=>banners.includes(x))) throw Error('Ugyldig sponsor-playlist');
  if(!['bottom-right','bottom-left','top-right','top-left'].includes(v.position)) throw Error('Ugyldig placering');
  return {enabled:bool(v.enabled),playlist:[...new Set(v.playlist)],interval:number(v.interval,3,600),position:v.position,width:number(v.width,200,1920),code:text(v.code,30),startedAt:previous.startedAt};
 }
 throw Error('Ukendt kanal');
}
export function parseRoom(value,allowEmpty=false) {
 let id=text(value,200).trim();
 if(!id&&allowEmpty)return '';
 if(id.startsWith('https://')) { const u=new URL(id);if(u.hostname!=='drafter.lol')throw Error('Brug et drafter.lol-link');id=u.pathname.match(/^\/draft\/([\w-]+)\/?$/)?.[1]||''; }
 if(!/^[\w-]{3,100}$/.test(id))throw Error('Ugyldigt draft-room');return id;
}
export function fromDrafter(payload,game=1) {
 let d=payload.draftData;if(!d)throw Error('Draft-data mangler');
 if(d.type==='series')d=d.drafts?.find(x=>x.gameNumber===game);
 if(!d)throw Error('Den valgte kamp er ikke afsluttet');
 const out={team1:d.blueName,team2:d.redName,phase:'DRAFT AFSLUTTET'};
 for(const side of ['blue','red'])for(const kind of ['Pick','Ban'])out[side+kind+'s']=Array.from({length:5},(_,i)=>d[side+kind+(i+1)]||'');
 for(const side of ['blue','red'])out[side+'PickLocks']=out[side+'Picks'].map(champion=>!!champion&&champion!=='None');
 return draftFields(out,Date.now());
}
export function remaining(timer,now=Date.now()) {return remainingCount(timer,now);}
export function apply(state,action,now=Date.now()) {
 const {channel}=action;if(!channels.includes(channel))throw Error('Ukendt kanal');
 if(action.revision!==state.revision)throw Object.assign(Error('En anden producent har ændret tilstanden. Genindlæs felterne og prøv igen.'),{status:409});
 const next=structuredClone(state);
 migrateCountdown(next);
 if(action.type==='stage'){
  next.preview[channel]=validate(channel,structuredClone(action.scene),next.preview[channel]);
  if(channel==='ingame')next.preview.ingame.startedAt=now;
  if(channel==='studio'){
   if(next.setup?.lol)reconcileSeriesStage(next,next.preview.studio);
   const match=lolMatchFromScene(next.setup,next.preview.studio),active=next.setup?.lol;
   if(match&&(!active||match.game!==active.game||match.swapSides!==active.swapSides||match.blue.score!==active.blue.score||match.red.score!==active.red.score))next.setup.lol=match;
   if(match&&next.setup.series)syncSeriesState(next);
  }
 }
 else if(action.type==='series-result'&&['studio','pause'].includes(channel))setSeriesResult(next,action);
 else if(action.type==='series-game'&&['studio','pause'].includes(channel))setSeriesGame(next,action.game);
 else if(action.type==='take') {
  next.program[channel]=structuredClone(next.preview[channel]);
  if(channel==='pause'&&next.program.pause.rotation)next.program.pause.rotation.startedAt=now;
  if(channel==='ingame')next.program.ingame.startedAt=now;
  next.blackout[channel]=false;next.lastTake[channel]=now;
 } else if(action.type==='blackout')next.blackout[channel]=!next.blackout[channel];
 else if(action.type==='timer')applyCountdown(next,action,now);
 else throw Error('Ukendt handling');
 syncCountdown(next);
 next.revision++;return next;
}
