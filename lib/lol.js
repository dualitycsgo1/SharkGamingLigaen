// Production metadata only. Live game telemetry never travels through this server.
export function lolContext(state){
 const s=state.program.studio;
 if(!state.setup||!s?.league?.match||s.league.id!==state.setup.leagueId||s.league.match.id!==state.setup.matchId)return null;
 const team=(t,score)=>({id:t.id,name:t.name,short:t.short,logo:t.logo,score,players:(t.players||[]).map(p=>({name:p.name,role:p.role,inGameName:state.lolAliases?.[`${t.id}:${p.name}`]||p.name}))});
 return {id:`${state.setup.leagueId}:${state.setup.matchId}:${state.setup.updatedAt}:${s.game}:${s.swapSides?1:0}`,league:s.league.name,game:s.game,format:s.league.match.format,blue:team(s.league.team1,s.score1),red:team(s.league.team2,s.score2)};
}
