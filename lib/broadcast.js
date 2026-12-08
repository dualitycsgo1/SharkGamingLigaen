import {parseRoom,validate} from './state.js';
import {hydrateScene} from './leagues.js';
import {interviewScene} from './interview.js';
import {rankTeams} from './tiebreak.js';
import {lolMatchFromScene} from './lol.js';
import {resolveSeriesFormat,createSeries,seriesSummary,syncSeriesState} from './series.js';
export const rotationCues=['match','standings','today','projection','lineup1','lineup2'];
export function danishDate(now=Date.now()){return new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Copenhagen',day:'2-digit',month:'2-digit',year:'numeric'}).format(now).replaceAll('/','-');}
export function projections(league,match){
 const format=typeof match.format==='string'?/^BO([13579])$/i.exec(match.format.trim()):null;
 if(!format)return {available:false,reason:'Kampformatet skal være BO1, BO3, BO5, BO7 eller BO9.'};
 if(match.completed)return {available:false,reason:'Kampen er allerede afgjort. Stillingen indeholder resultatet.'};
 if(league.teams.some(t=>!Number.isFinite(t.points)))return {available:false,reason:'Der mangler point i stillingen.'};
 const needed=(Number(format[1])+1)/2;
 if([match.score1,match.score2].some(score=>score!=null&&(!Number.isInteger(score)||score<0||score>=needed)))return {available:false,reason:'Ugyldige mapresultater for den igangværende kamp.'};
 const completed=league.matches.filter(m=>m.completed&&m.id!==match.id);
 if(completed.some(m=>!Number.isInteger(m.score1)||!Number.isInteger(m.score2))||league.teams.some(t=>t.played>completed.filter(m=>m.team1Id===t.id||m.team2Id===t.id).length))return {available:false,reason:'Der mangler mapresultater til tiebreakberegningen.'};
 const outcomes=[match.team1Id,match.team2Id].map((winner,i)=>{
  const totals=league.teams.map(t=>({...t,points:t.points+(t.id===winner?3:0)}));
  const variants=[];
  for(let lost=0;lost<needed;lost++){
   const score1=i===0?needed:lost,score2=i===1?needed:lost;
   if(score1<(match.score1??0)||score2<(match.score2??0))continue;
   variants.push(rankTeams(totals,[...completed,{...match,score1,score2,completed:true}]));
  }
  return Object.fromEntries([match.team1Id,match.team2Id].map(id=>{
   const results=variants.map(rows=>rows.find(t=>t.id===id));
   return [id,{points:totals.find(t=>t.id===id).points,min:Math.min(...results.map(t=>t.min)),max:Math.max(...results.map(t=>t.max))}];
  }));
 });
 return {available:true,teams:[match.team1Id,match.team2Id].map((id,i)=>({id,win:outcomes[i][id],loss:outcomes[1-i][id]}))};
}
export function productionContext(league,match,now=Date.now()){
 const expand=m=>({...m,team1:league.teams.find(t=>t.id===m.team1Id),team2:league.teams.find(t=>t.id===m.team2Id)});
 return {date:danishDate(now),standings:league.teams,today:league.matches.filter(m=>m.id!==match.id&&m.date===danishDate(now)).map(expand),projection:projections(league,match)};
}
export function setupProduction(state,request,league,now=Date.now()){
 if(request.revision!==state.revision)throw Object.assign(Error('Opsætningen er ændret. Genindlæs og prøv igen.'),{status:409});
 const match=league.matches.find(m=>m.id===request.matchId);if(!match)throw Error('Vælg en kamp i divisionen');
 const sameMatch=state.setup?.leagueId===league.id&&state.setup?.matchId===match.id&&[state.setup?.lol?.blue?.id,state.setup?.lol?.red?.id].every(id=>[match.team1Id,match.team2Id].includes(id));
 const {format,formatSource}=resolveSeriesFormat(match.format,request.format??(sameMatch?state.setup.series?.format||state.setup.format:null));
 const maxGames=Number(format.slice(2));
 const u=new URL(request.draftUrl);if(u.protocol!=='https:'||u.hostname!=='drafter.lol'||u.username||u.password)throw Error('Brug et HTTPS-link fra drafter.lol');
 const room=parseRoom(request.draftUrl),game=Number(u.searchParams.get('game')||1);if(!Number.isInteger(game)||game<1||game>maxGames)throw Error(`Game skal være mellem 1 og ${maxGames}`);
 const interval=Number(request.interval??14);if(!Number.isInteger(interval)||interval<8||interval>60)throw Error('Rotation skal være 8–60 sekunder per grafik');
 const baseline=sameMatch?Object.fromEntries(['blue','red'].map(side=>[state.setup.lol[side].id,state.setup.lol[side].score])):{[match.team1Id]:match.score1??0,[match.team2Id]:match.score2??0};
 const series=createSeries({format,formatSource,teamIds:[match.team1Id,match.team2Id],baseScores:baseline,previous:sameMatch?state.setup.series:null});
 const summary=seriesSummary(series);
 if(summary.completed&&game>summary.decidedGame)throw Error('Serien er afgjort. Der er ikke flere games.');
 const resolvedMatch={...match,format,score1:summary.scores[match.team1Id],score2:summary.scores[match.team2Id],completed:summary.completed};
 const resolvedLeague={...league,matches:league.matches.map(m=>m.id===match.id?resolvedMatch:m)};
 const next=structuredClone(state),context=productionContext(resolvedLeague,resolvedMatch,now);
 const choice={leagueId:league.id,matchId:match.id,team1Id:match.team1Id,team2Id:match.team2Id,graphic:'match',page:1,round:''};
 const pause=hydrateScene({...next.preview.pause,selection:choice},resolvedLeague);
 Object.assign(pause,{production:context,rotation:{enabled:true,interval,startedAt:now},cue:'match'});
 const studio=hydrateScene({...next.preview.studio,selection:choice},resolvedLeague);
 const swapSides=sameMatch&&!!state.setup.lol.swapSides;
 Object.assign(studio,{swapSides,production:context,graphic:'draft',source:'bridge',room,game,follow:true,phase:'AFVENTER DRAFT',bluePicks:Array(5).fill(''),redPicks:Array(5).fill(''),blueBans:Array(5).fill(''),redBans:Array(5).fill(''),bluePickLocks:Array(5).fill(null),redPickLocks:Array(5).fill(null),draftClock:null,draftObservedAt:0});
 if(swapSides){[studio.team1,studio.team2]=[studio.team2,studio.team1];[studio.score1,studio.score2]=[studio.score2,studio.score1];[studio.league.team1,studio.league.team2]=[studio.league.team2,studio.league.team1];}
 next.preview.interview=interviewScene(league,{leagueId:league.id,matchId:match.id});
 next.preview.pause=validate('pause',pause,next.preview.pause);next.preview.studio=validate('studio',studio,next.preview.studio);
 next.setup={leagueId:league.id,leagueName:league.name,matchId:match.id,team1:pause.team1,team2:pause.team2,draftUrl:`https://drafter.lol/draft/${room}?game=${game}`,room,game,interval,format,formatSource,series,updatedAt:now};
 next.setup.lol=lolMatchFromScene(next.setup,next.preview.studio);
 if(!next.setup.lol)throw Error('Kampens hold mangler i Setup');
 syncSeriesState(next);
 next.revision++;return next;
}
