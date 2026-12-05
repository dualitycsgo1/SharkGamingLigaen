import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
export const teamId=name=>createHash('sha256').update(name.trim().normalize('NFC').toLocaleLowerCase('da-DK')).digest('hex').slice(0,12);
const bye=name=>/^(oversidder|bye|ledig)$/i.test(name.trim());
const txt=c=>String(c?.formattedValue??c?.effectiveValue?.stringValue??'').trim();
function num(c){if(c?.effectiveValue?.errorValue)return null;const n=c?.effectiveValue?.numberValue;return Number.isFinite(n)?n:null;}
function cells(sheet){const result=[];for(const block of sheet?.data||[]){for(const [i,row]of(block.rowData||[]).entries()){const r=(block.startRow||0)+i;result[r]??=[];for(const [j,c]of(row.values||[]).entries())result[r][(block.startColumn||0)+j]=c;}}return result;}
function logoPath(value){return typeof value==='string'&&/^\/assets\/teams\/[\w.-]+\.(png|jpg|webp|svg)$/.test(value)?value:'';}
export function parseLeague(payload,config,logos={},now=Date.now()){
 const byName=Object.fromEntries((payload.sheets||[]).map(s=>[s.properties.title,s]));
 for(const name of ['Gruppetabel','Kampoverblik','Holdkort'])if(!byName[name])throw Error(`Arket mangler fanen ${name}`);
 const standing=cells(byName.Gruppetabel),schedule=cells(byName.Kampoverblik),cards=cells(byName.Holdkort);
 if(txt(standing[6]?.[8])!=='Point'||txt(schedule[2]?.[1])!=='Runde')throw Error('Arkets kolonner er ændret; kontrollér integrationens mapping');
 const names=new Map();
 cards.forEach((row,r)=>row.forEach((c,j)=>{if(txt(c)==='Holdnavn'&&txt(row[j+2])==='Holdlogo'){
  const name=txt(cards[r+1]?.[j]);if(name&&!bye(name))names.set(name,{players:Array.from({length:5},(_,i)=>({role:txt(cards[r+9+i]?.[j+2]),name:txt(cards[r+9+i]?.[j+3])})),short:txt(cards[r+1]?.[j+1]),logo:logoPath(logos[config.id]?.[name]||logos[name])});
 }}));
 const warnings=[];
 const teams=standing.slice(7).flatMap((row,i)=>{
  const name=txt(row[3]);if(!name||bye(name)||!Number.isFinite(num(row[1])))return [];
  if(!names.has(name))throw Error(`Holdet ${name} i stillingen findes ikke i Holdkort`);
  const team={id:teamId(name),name,...names.get(name),rank:num(row[1]),played:num(row[5]),wins:num(row[6]),losses:num(row[7]),points:num(row[8]),tiebreak:txt(row[9]),sourceRow:i+8};
  if([team.played,team.wins,team.losses,team.points].includes(null))warnings.push(`Manglende tal i stillingen for ${name}`);
  return [team];
 });
 if(!teams.length)throw Error('Ingen hold fundet i Gruppetabel');
 const byTeam=new Map(teams.map(t=>[t.name,t]));let round='';
 const matches=[];
 schedule.forEach((row,i)=>{
  if(i<3)return;if(txt(row[1]))round=txt(row[1]);
  const a=txt(row[5]),b=txt(row[9]);if(!a||!b||bye(a)||bye(b))return;
  if(!byTeam.has(a)||!byTeam.has(b)){warnings.push(`Kamp på række ${i+1} har ukendte hold`);return;}
  const score1=num(row[6]),score2=num(row[8]),format=txt(row[7]);
  const bestOf=/^BO([13579])$/i.exec(format),needed=bestOf?(Number(bestOf[1])+1)/2:null;
  matches.push({id:`row-${i+1}`,round,date:txt(row[2]),time:txt(row[3]),format,team1Id:byTeam.get(a).id,team2Id:byTeam.get(b).id,score1,score2,completed:needed!==null&&score1!==null&&score2!==null&&(score1>=needed||score2>=needed),sourceRow:i+1});
 });
 return {schema:2,id:config.id,name:config.name,title:payload.properties?.title||config.name,season:txt(standing[3]?.[1]),sourceUrl:`https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/edit`,fetchedAt:now,stale:false,teams,matches,warnings};
}
export function createLeagueService({configs,logos={},apiKey,dir,fetcher=fetch,now=Date.now}){
 const cache=new Map(),pending=new Map();
 for(const config of configs){const path=resolve(dir,`league-${config.id}.json`);try{const d=JSON.parse(readFileSync(path,'utf8'));if(d.schema===2&&d.id===config.id&&Array.isArray(d.teams)&&Array.isArray(d.matches))cache.set(config.id,d);}catch{}}
 async function get(id,refresh=false){
  const config=configs.find(c=>c.id===id);if(!config)throw Object.assign(Error('Ukendt liga'),{status:404});
  const existing=cache.get(id);if(!refresh&&existing&&now()-existing.fetchedAt<60000)return existing;
  if(pending.has(id))return pending.get(id);
  const task=(async()=>{
   try{
    const currentKey=typeof apiKey==='function'?apiKey():apiKey;
    if(!currentKey)throw Error('Google Sheets API-nøglen mangler i service-indstillingerne.');
    const url=new URL(`https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}`);
    // Read public lineup roles and gamertags only; exclude Riot IDs, staff and contact data.
    for(const range of ["'Gruppetabel'!B4:J100","'Kampoverblik'!B3:N200","'Holdkort'!B5:AX6","'Holdkort'!B28:AX29"])url.searchParams.append('ranges',range);
    for(const columns of ['D:E','N:O','X:Y','AH:AI','AR:AS']){const [a,b]=columns.split(':');for(const [start,end]of [[14,18],[37,41]])url.searchParams.append('ranges',`'Holdkort'!${a}${start}:${b}${end}`);}
    url.searchParams.set('fields','properties(title),sheets(properties(title),data(startRow,startColumn,rowData(values(formattedValue,effectiveValue))))');
    const response=await fetcher(url,{headers:{'X-Goog-Api-Key':currentKey},signal:AbortSignal.timeout(15000),redirect:'error'});
    if(!response.ok)throw Error(`Google Sheets svarer ${response.status}. Kontrollér API-nøgle, Sheets API og arkets læseadgang.`);
    const result=parseLeague(await response.json(),config,logos,now());
    writeFileSync(resolve(dir,`league-${id}.json.tmp`),JSON.stringify(result));renameSync(resolve(dir,`league-${id}.json.tmp`),resolve(dir,`league-${id}.json`));cache.set(id,result);return result;
   }catch(error){if(existing)return {...existing,stale:true,error:error.message};throw error;}
   finally{pending.delete(id);}
  })();pending.set(id,task);return task;
 }
 return {get,list:()=>configs.map(({id,name})=>({id,name})),get configured(){return !!(typeof apiKey==='function'?apiKey():apiKey);}};
}
export function selection(value){
 if(!value?.leagueId)return null;
 const id=v=>{if(typeof v!=='string'||!/^[a-zA-Z0-9_-]{0,80}$/.test(v))throw Error('Ugyldigt liga-/holdvalg');return v;};
 const graphic=['holding','match','standings','schedule'].includes(value.graphic)?value.graphic:'holding';
 const page=Number(value.page??1);if(!Number.isInteger(page)||page<1||page>100)throw Error('Ugyldig side');
 if(typeof(value.round??'')!=='string'||(value.round||'').length>80)throw Error('Ugyldig runde');
 return {leagueId:id(value.leagueId),team1Id:id(value.team1Id||''),team2Id:id(value.team2Id||''),matchId:id(value.matchId||''),graphic,page,round:value.round||''};
}
export function hydrateScene(scene,league){
 const s=selection(scene.selection);const out={...scene,selection:s,league:null};
 if(!s)return out;if(s.leagueId!==league.id)throw Error('Forkert liga');
 let a=league.teams.find(t=>t.id===s.team1Id),b=league.teams.find(t=>t.id===s.team2Id);
 const match=s.matchId?league.matches.find(m=>m.id===s.matchId):null;
 if(s.matchId&&!match)throw Error('Kampen findes ikke længere. Vælg den igen.');
 if(match){a=league.teams.find(t=>t.id===match.team1Id);b=league.teams.find(t=>t.id===match.team2Id);s.team1Id=a.id;s.team2Id=b.id;}
 if(s.team1Id&&!a||s.team2Id&&!b)throw Error('Holdet findes ikke i den valgte liga');
 if(a&&b&&a.id===b.id)throw Error('Vælg to forskellige hold');
 if(['holding','match'].includes(s.graphic)&&(!a||!b))throw Error('Vælg begge hold eller en kamp');
 if(a)out.team1=a.name;if(b)out.team2=b.name;
 if(match){if('score1'in out){out.score1=match.score1??0;out.score2=match.score2??0;}if('info'in out)out.info=`${league.name} · ${match.round} · ${match.date} ${match.time}`;}
 const matches=league.matches.filter(m=>!s.round||m.round===s.round);
 if(s.graphic==='schedule'&&(!matches.length||(s.page-1)*8>=matches.length))throw Error('Ingen kampe på den valgte side/runde');
 if(s.graphic==='standings'&&(s.page-1)*10>=league.teams.length)throw Error('Ingen hold på denne side');
 out.league={id:league.id,name:league.name,season:league.season,fetchedAt:league.fetchedAt,stale:league.stale,team1:a||null,team2:b||null,match,standings:league.teams.slice((s.page-1)*10,s.page*10),matches:matches.slice((s.page-1)*8,s.page*8).map(m=>({...m,team1:league.teams.find(t=>t.id===m.team1Id),team2:league.teams.find(t=>t.id===m.team2Id)})),totalMatches:matches.length,totalTeams:league.teams.length};
 return out;
}
