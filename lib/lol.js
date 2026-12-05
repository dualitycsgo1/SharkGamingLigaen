// Match metadata belongs to completed Setup, independently of OBS preview/program.
// This module publishes metadata only; player statistics use a separate local adapter.
export function lolMatchFromScene(setup,scene){
 const league=scene?.league;
 if(!setup||league?.id!==setup.leagueId||league?.match?.id!==setup.matchId||!league?.team1||!league?.team2)return null;
 const team=(t,score)=>({id:t.id,name:t.name,short:t.short,logo:t.logo,score,players:(t.players||[]).map(p=>({name:p.name,role:p.role}))});
 return {leagueId:setup.leagueId,matchId:setup.matchId,league:league.name,format:setup.series?.format||setup.format||league.match.format,game:scene.game,swapSides:!!scene.swapSides,blue:team(league.team1,scene.score1),red:team(league.team2,scene.score2)};
}
export function migrateLolMatch(state){
 if(!state.setup||state.setup.lol)return false;
 const match=lolMatchFromScene(state.setup,state.preview?.studio)||lolMatchFromScene(state.setup,state.program?.studio);
 if(!match)return false;
 state.setup.lol=match;
 return true;
}
export function lolContext(state){
 const setup=state.setup,match=setup?.lol;
 if(!match||match.leagueId!==setup.leagueId||match.matchId!==setup.matchId)return null;
 const team=t=>({...t,players:t.players.map(p=>({...p,inGameName:state.lolAliases?.[`${t.id}:${p.name}`]||p.name}))});
 return {id:`${setup.leagueId}:${setup.matchId}:${setup.updatedAt}:${match.game}:${match.swapSides?1:0}`,league:match.league,game:match.game,format:match.format,blue:team(match.blue),red:team(match.red)};
}
