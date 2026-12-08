import {readDraftClock,draftPickLocks,draftObservationTime} from '../public/draft-clock.js';
const channels=new Set(['pause','studio','ingame','interview']);
const scalar=value=>value===null||['string','number','boolean'].includes(typeof value);
const fields=(source,keys)=>Object.fromEntries(keys.filter(key=>Object.hasOwn(source||{},key)&&scalar(source[key])).map(key=>[key,source[key]]));
const list=(value,project)=>Array.isArray(value)?value.map(project):[];
const strings=value=>Array.isArray(value)?value.filter(item=>typeof item==='string'):[];
function team(value){
 if(!value)return null;
 return {...fields(value,['id','name','short','logo','rank','points','played','wins','losses']),players:list(value.players,player=>fields(player,['name','role']))};
}
function match(value){
 if(!value)return null;
 return {...fields(value,['date','time','round','format','score1','score2','completed']),...(value.team1?{team1:team(value.team1)}:{}),...(value.team2?{team2:team(value.team2)}:{})};
}
function league(value){
 if(!value)return null;
 return {...fields(value,['name','season']),team1:team(value.team1),team2:team(value.team2),match:match(value.match),standings:list(value.standings,team),matches:list(value.matches,match)};
}
function production(value){
 if(!value)return null;
 const projection=value.projection;
 return {...fields(value,['date']),standings:list(value.standings,team),today:list(value.today,match),projection:{...fields(projection,['available']),teams:list(projection?.teams,row=>({...fields(row,['id']),win:fields(row.win,['min','max','points']),loss:fields(row.loss,['min','max','points'])}))}};
}
function scene(channel,value,now){
 if(!value)return {};
 if(channel==='ingame')return {...fields(value,['enabled','interval','position','width','code','startedAt']),playlist:strings(value.playlist)};
 if(channel==='interview')return {...fields(value,['playerKey']),league:value.league?fields(value.league,['name']):null,player:value.player?{...fields(value.player,['name','role']),team:team(value.player.team)}:null};
 const shared={...fields(value,['team1','team2']),league:league(value.league),selection:value.selection?fields(value.selection,['team1Id','team2Id','graphic','page']):null};
 if(channel==='pause')return {...shared,...fields(value,['screen','info','showTimer','cue']),rotation:fields(value.rotation,['enabled','interval','startedAt']),production:production(value.production)};
 return {...shared,...fields(value,['score1','score2','game','phase','graphic']),production:value.production?{}:null,...Object.fromEntries(['bluePicks','redPicks','blueBans','redBans'].map(key=>[key,strings(value[key])])),...Object.fromEntries(['blue','red'].map(side=>[side+'PickLocks',draftPickLocks(value[side+'PickLocks'],value[side+'Picks'])])),draftClock:readDraftClock(value.draftClock,now),draftObservedAt:draftObservationTime(value.draftObservedAt,now)};
}

// OBS receives only the selected bus and channel's render data. Never spread a
// persisted scene here: draft rooms, setup, credentials and future fields stay private.
export function outputState(state,{channel,bus='program',now=Date.now()}={}){
 if(!channels.has(channel)||!['program','preview'].includes(bus))throw Object.assign(Error('Ukendt output eller bus'),{status:400});
 const hidden=bus==='program'&&!!state.blackout?.[channel];
 const selected=hidden?{}:scene(channel,state[bus]?.[channel],now);
 const result={revision:state.revision,serverTime:now,[bus]:{[channel]:selected},blackout:{[channel]:!!state.blackout?.[channel]},lastTake:{[channel]:state.lastTake?.[channel]||0}};
 if(channel==='pause'&&!hidden&&selected.showTimer)result.countdown=fields(state.countdown||state.program?.pause?.timer,['remaining','endAt','duration']);
 return result;
}
