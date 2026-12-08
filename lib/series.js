const formats=new Set(['BO1','BO3','BO5']);
const validId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(value);
export function normalizeSeriesFormat(value){const format=typeof value==='string'?value.trim().toUpperCase():'';return formats.has(format)?format:null;}
export function resolveSeriesFormat(sheetFormat,manualFormat){
 const sheet=normalizeSeriesFormat(sheetFormat);
 if(sheet)return {format:sheet,formatSource:'sheet'};
 const manual=normalizeSeriesFormat(manualFormat);
 if(!manual)throw Error('Kampformatet mangler eller er ugyldigt i arket. Vælg BO1, BO3 eller BO5 i Setup.');
 return {format:manual,formatSource:'manual'};
}
export function seriesSummary(series){
 const format=normalizeSeriesFormat(series?.format);
 if(!format)throw Error('Vælg BO1, BO3 eller BO5 i Setup.');
 const teamIds=series.teamIds;
 if(!Array.isArray(teamIds)||teamIds.length!==2||!teamIds.every(validId)||teamIds[0]===teamIds[1])throw Error('Seriens hold mangler i Setup.');
 const maxGames=Number(format.slice(2)),winsNeeded=(maxGames+1)/2;
 const scores=Object.fromEntries(teamIds.map(id=>[id,series.baseScores?.[id]]));
 if(Object.values(scores).some(value=>!Number.isInteger(value)||value<0||value>winsNeeded))throw Error('Seriens udgangspunkt har ugyldige resultater.');
 const baseGames=Object.values(scores).reduce((a,b)=>a+b,0);
 if(baseGames>maxGames||Object.values(scores).filter(value=>value===winsNeeded).length>1)throw Error('Begge hold kan ikke have vundet serien.');
 if(series.baseGames!==undefined&&series.baseGames!==baseGames)throw Error('Seriens importerede games stemmer ikke med resultatet.');
 if(!series.results||typeof series.results!=='object'||Array.isArray(series.results))throw Error('Seriens game-resultater er ugyldige.');
 const entries=Object.entries(series.results);
 if(entries.length>maxGames)throw Error('For mange game-resultater i serien.');
 let winnerTeamId=teamIds.find(id=>scores[id]===winsNeeded)||null,decidedGame=winnerTeamId?baseGames:null;
 const results={};
 for(const [key,winner]of entries.sort(([a],[b])=>Number(a)-Number(b))){
  if(!/^[1-5]$/.test(key)||Number(key)>maxGames||!teamIds.includes(winner))throw Error('Ugyldigt game eller vinder i serien.');
  const game=Number(key);
  if(game<=baseGames)throw Error('Dette game indgår allerede i det importerede resultat og kan ikke markeres igen.');
  if(winnerTeamId)throw Error('Serien er allerede afgjort før dette game. Fjern de senere resultater først.');
  scores[winner]++;results[key]=winner;
  if(scores[winner]===winsNeeded){winnerTeamId=winner;decidedGame=game;}
 }
 const lastGame=Math.max(baseGames,...Object.keys(results).map(Number));
 return {format,maxGames,winsNeeded,teamIds:[...teamIds],scores,baseGames,results,completed:!!winnerTeamId,winnerTeamId,decidedGame,nextGame:winnerTeamId?null:Math.min(maxGames,lastGame+1)};
}
export function createSeries({format,formatSource,teamIds,baseScores,previous}){
 const keep=previous&&Array.isArray(previous.teamIds)&&teamIds.every(id=>previous.teamIds.includes(id));
 const series={format,formatSource,teamIds:[...teamIds],baseScores:structuredClone(keep?previous.baseScores:baseScores),results:structuredClone(keep?previous.results:{})};
 series.baseGames=Object.values(series.baseScores).reduce((a,b)=>a+b,0);
 seriesSummary(series);return series;
}
const matching=(setup,scene)=>scene?.league?.id===setup?.leagueId&&scene?.league?.match?.id===setup?.matchId;
export function ensureSeries(state){
 const setup=state.setup,match=setup?.lol;
 if(!setup||!match)throw Error('Vælg kampen i Setup først.');
 if(!setup.series){
  const format=normalizeSeriesFormat(setup.format)||normalizeSeriesFormat(match.format);
  if(!format)throw Error('Kampformatet mangler. Vælg BO1, BO3 eller BO5 i Setup først.');
  setup.series=createSeries({format,formatSource:setup.formatSource||'sheet',teamIds:[match.blue.id,match.red.id],baseScores:{[match.blue.id]:match.blue.score??0,[match.red.id]:match.red.score??0}});
 }
 seriesSummary(setup.series);
 if(!setup.series.teamIds.includes(match.blue?.id)||!setup.series.teamIds.includes(match.red?.id)||match.blue.id===match.red.id)throw Error('Seriens hold stemmer ikke med den aktive kamp. Genindlæs Setup.');
 setup.format=setup.series.format;setup.formatSource=setup.series.formatSource;
 setup.game??=match.game;
 return setup.series;
}
export function syncSeriesState(state){
 const setup=state.setup,series=ensureSeries(state),summary=seriesSummary(series);
 setup.lol.format=series.format;setup.lol.game=setup.game;
 for(const side of ['blue','red'])setup.lol[side].score=summary.scores[setup.lol[side].id];
 for(const scene of Object.values(state.preview)){
  if(!matching(setup,scene))continue;
  const match=scene.league.match;
  match.format=series.format;
  match.score1=summary.scores[match.team1Id||series.teamIds[0]];
  match.score2=summary.scores[match.team2Id||series.teamIds[1]];
  match.completed=summary.completed;
  if('score1'in scene){scene.score1=summary.scores[scene.league.team1.id];scene.score2=summary.scores[scene.league.team2.id];}
 }
 return summary;
}
function checkGame(summary,game){if(!Number.isInteger(game)||game<1||game>summary.maxGames)throw Error(`Game skal være mellem 1 og ${summary.maxGames}.`);}
export function setSeriesResult(state,{game,winnerTeamId}){
 const series=ensureSeries(state),summary=seriesSummary(series);checkGame(summary,game);
 if(game<=summary.baseGames)throw Error('Dette game indgår allerede i det importerede resultat og kan ikke markeres igen.');
 if(winnerTeamId!==null&&!series.teamIds.includes(winnerTeamId))throw Error('Vælg et af kampens hold som vinder.');
 if(winnerTeamId===null)delete series.results[game];else series.results[game]=winnerTeamId;
 seriesSummary(series);syncSeriesState(state);
}
export function setSeriesGame(state,game){
 const summary=seriesSummary(ensureSeries(state));checkGame(summary,game);
 if(summary.completed&&game>summary.decidedGame)throw Error('Serien er afgjort. Der er ikke flere games.');
 const setup=state.setup,studio=state.preview.studio;
 const changed=setup.game!==game;
 setup.game=game;setup.lol.game=game;
 if(setup.room)setup.draftUrl=`https://drafter.lol/draft/${setup.room}?game=${game}`;
 if(matching(setup,studio)){
  studio.game=game;
  if(changed){for(const key of ['bluePicks','redPicks','blueBans','redBans'])studio[key]=Array(5).fill('');studio.bluePickLocks=Array(5).fill(null);studio.redPickLocks=Array(5).fill(null);studio.draftClock=null;studio.draftObservedAt=0;studio.phase='AFVENTER DRAFT';}
 }
 syncSeriesState(state);
}
// Existing manual score controls remain supported. Their totals become the
// imported baseline minus explicitly tracked wins, so a side swap cannot move
// wins to the other team and a graphics-only edit cannot reset the ledger.
export function reconcileSeriesStage(state,scene){
 if(!matching(state.setup,scene))return;
 const series=ensureSeries(state),summary=seriesSummary(series);
 const supplied={[scene.league.team1.id]:scene.score1,[scene.league.team2.id]:scene.score2};
 if(series.teamIds.some(id=>supplied[id]!==summary.scores[id])){
  const counts=Object.fromEntries(series.teamIds.map(id=>[id,Object.values(series.results).filter(winner=>winner===id).length]));
  series.baseScores=Object.fromEntries(series.teamIds.map(id=>[id,supplied[id]-counts[id]]));
  series.baseGames=Object.values(series.baseScores).reduce((a,b)=>a+b,0);
  seriesSummary(series);
 }
 scene.league.match.format=series.format;
 setSeriesGame(state,scene.game);
}
