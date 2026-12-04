export function interviewScene(league,setup,playerKey=''){
 if(!setup||league?.id!==setup.leagueId)throw Error('Vælg en kamp i Setup først');
 const match=league.matches.find(m=>m.id===setup.matchId);
 if(!match)throw Error('Kampen findes ikke længere. Opdatér Setup.');
 const teams=[match.team1Id,match.team2Id].map(id=>league.teams.find(t=>t.id===id));
 const players=teams.flatMap(team=>(team?.players||[]).map((p,index)=>({key:`${team.id}:${index}`,name:p.name,role:p.role,team:{id:team.id,name:team.name,logo:team.logo,short:team.short}}))).filter(p=>p.name?.trim());
 const player=players.find(p=>p.key===playerKey)||null;
 if(playerKey&&!player)throw Error('Vælg en spiller fra kampens to hold');
 return {playerKey,player,players,matchId:match.id,league:{id:league.id,name:league.name,season:league.season}};
}
