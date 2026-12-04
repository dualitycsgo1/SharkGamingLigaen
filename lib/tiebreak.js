// Rule 6.5: restart from head-to-head whenever a tied group splits.
export function rankTeams(teams,matches){
 const completed=matches.filter(m=>m.completed);
 const difference=id=>completed.reduce((sum,m)=>sum+(m.team1Id===id?m.score1-m.score2:m.team2Id===id?m.score2-m.score1:0),0);
 const partition=(group,value)=>{
  const buckets=new Map();
  for(const team of group){const key=value(team);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(team);}
  return [...buckets.entries()].sort((a,b)=>b[0]-a[0]).map(([,items])=>items);
 };
 const resolve=group=>{
  if(group.length<2)return [group];
  const ids=new Set(group.map(t=>t.id));
  const internal=id=>completed.reduce((sum,m)=>sum+(ids.has(m.team1Id)&&ids.has(m.team2Id)&&((m.team1Id===id&&m.score1>m.score2)||(m.team2Id===id&&m.score2>m.score1))?3:0),0);
  for(const value of [t=>internal(t.id),t=>difference(t.id)]){
   const groups=partition(group,value);
   if(groups.length>1)return groups.flatMap(resolve);
  }
  return [group];
 };
 const groups=partition(teams,t=>t.points).flatMap(resolve);
 let position=1;
 return groups.flatMap(group=>{const min=position,max=position+group.length-1;position=max+1;return group.map(t=>({...t,min,max,mapDifference:difference(t.id)}));});
}
