import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSeriesFormat,renderSetupFormat,seriesFormatLabel,seriesView,renderSeriesControls,mountSeriesControls} from '../public/series-controls.js';

const fixture=()=>({setup:{game:1,format:'BO3',formatSource:'sheet',lol:{game:1,format:'BO3',blue:{id:'a',name:'Blue Team',score:0},red:{id:'b',name:'Red Team',score:0}},series:{format:'BO3',formatSource:'sheet',teamIds:['a','b'],baseScores:{a:0,b:0},baseGames:0,results:{}}}});
function mockRoot(){
 let html='';
 return {
  dataset:{},isConnected:true,winners:[],select:null,next:null,undo:null,swap:null,
  get innerHTML(){return html;},
  set innerHTML(value){
   html=value;
   this.winners=[...value.matchAll(/data-series-winner="([^"]+)"/g)].map(([,id])=>({dataset:{seriesWinner:id}}));
   this.select=value.includes('data-series-game')?{value:value.match(/<option value="(\d+)" selected/)?.[1]||'1'}:null;
   const next=value.match(/data-series-next="(\d+)"/);this.next=next?{dataset:{seriesNext:next[1]}}:null;
   this.undo=value.includes('data-series-undo')?{}:null;
   this.swap=value.includes('data-swap-sides')?{}:null;
  },
  querySelectorAll(selector){assert.equal(selector,'[data-series-winner]');return this.winners;},
  querySelector(selector){return {'[data-series-game]':this.select,'[data-series-next]':this.next,'[data-series-undo]':this.undo,'[data-swap-sides]':this.swap}[selector]||null;}
 };
}

test('Setup trusts only BO1/BO3/BO5 from the sheet and otherwise requires an explicit selection',()=>{
 assert.deepEqual(parseSeriesFormat(' bO3 '),{format:'BO3',bestOf:3,winsNeeded:2});
 assert.equal(seriesFormatLabel('BO5'),'BO5 · først til 3 sejre');
 assert.equal(seriesFormatLabel('BO1'),'BO1 · først til 1 sejr');
 const trusted=renderSetupFormat({format:'Bo3'},'BO5');
 assert.match(trusted,/BO3 · først til 2 sejre/);assert.doesNotMatch(trusted,/name="format"|BO5/);
 for(const format of ['',null,'BO2','BO7','BO99999999999','<img src=x onerror=alert(1)>']){
  assert.equal(parseSeriesFormat(format),null);
  const html=renderSetupFormat({format},'BO5');
  assert.match(html,/<select name="format" required>/);
  assert.match(html,/<option value="BO5" selected>/);
  assert.equal((html.match(/<option value="BO[135]"/g)||[]).length,3);
  assert.doesNotMatch(html,/<img src=x/);
 }
 assert.doesNotMatch(renderSetupFormat(null),/<select/);
});

test('Series scores and winner buttons follow stable team IDs after swapping blue/red',()=>{
 const state=fixture();
 [state.setup.lol.blue,state.setup.lol.red]=[state.setup.lol.red,state.setup.lol.blue];
 state.setup.series.results={1:'a'};
 const view=seriesView(state);
 assert.deepEqual(view.teams.map(team=>[team.id,team.name,team.score]),[['a','Blue Team',1],['b','Red Team',0]]);
 const html=renderSeriesControls(state);
 assert.match(html,/data-series-winner="a" aria-pressed="true" disabled/);
 assert.match(html,/Registreret: Blue Team vandt game 1/);
 assert.match(html,/data-series-next="2"/);
 assert.match(html,/<option value="1" selected/);
});

test('Winning the series disables future games but leaves registered results available for correction and undo',()=>{
 const state=fixture();state.setup.game=state.setup.lol.game=2;state.setup.series.results={1:'a',2:'a'};
 const view=seriesView(state);assert.equal(view.completed,true);assert.equal(view.decidedGame,2);
 const html=renderSeriesControls(state);
 assert.match(html,/Blue Team har vundet serien <strong>2–0<\/strong>/);
 assert.match(html,/<option value="3"\s+disabled/);
 assert.match(html,/data-series-next="3" disabled/);
 assert.match(html,/data-series-winner="b" aria-pressed="false" >/);
 assert.match(html,/data-series-undo/);
 state.setup.series.results={1:'a',2:'b'};
 assert.equal(seriesView(state).completed,false);
 assert.doesNotMatch(renderSeriesControls(state),/data-series-next="3" disabled/);
});

test('Imported and legacy scores remain a read-only baseline without fabricated historical winners',()=>{
 const state=fixture();state.setup.series.baseScores={a:1,b:0};state.setup.series.baseGames=1;
 let html=renderSeriesControls(state);
 assert.match(html,/indgår i den overførte seriescore/);
 assert.equal((html.match(/data-series-winner="[ab]" aria-pressed="false" disabled/g)||[]).length,2);
 assert.doesNotMatch(html,/data-series-undo|Registreret:/);
 delete state.setup.series;state.setup.lol.blue.score=1;
 assert.equal(seriesView(state).baseGames,1);
 state.setup.game=state.setup.lol.game=2;
 html=renderSeriesControls(state);assert.doesNotMatch(html,/data-series-winner="[ab]" aria-pressed="false" disabled/);
});

test('BO1/BO5 produce bounded game choices and names, IDs, errors and logos cannot inject markup',()=>{
 for(const format of ['BO1','BO5']){
  const state=fixture();state.setup.series.format=format;
  const html=renderSeriesControls(state);
  assert.equal((html.match(/<option value="\d+"/g)||[]).length,Number(format.slice(2)));
 }
 const state=fixture(),payload='"><img src=x onerror=alert(1)>';
 state.setup.lol.blue.name=payload;state.setup.lol.blue.logo='javascript:alert(1)';
 const html=renderSeriesControls(state,{error:payload});
 assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src=x|src="javascript:/);
 assert.equal(renderSeriesControls({}), '');
 assert.doesNotMatch(renderSeriesControls({setup:{format:'BO1000000'}}),/data-series-winner/);
});

test('Winner registration is awaited, double clicks are ignored, and next game is a separate action',async()=>{
 let state=fixture(),release;
 const calls=[],root=mockRoot();
 const action=(type,payload)=>{
  calls.push({type,...payload});
  if(type==='series-result')return new Promise(resolve=>{release=resolve;});
  state=structuredClone(state);state.setup.game=state.setup.lol.game=payload.game;return Promise.resolve(true);
 };
 mountSeriesControls({root,state,getState:()=>state,action});
 const button=root.winners[0],pending=button.onclick();button.onclick();
 assert.equal(calls.length,1);assert.deepEqual(calls[0],{type:'series-result',game:1,winnerTeamId:'a'});
 assert.match(root.innerHTML,/aria-busy="true"/);assert.doesNotMatch(root.innerHTML,/Bekræftet vinder/);
 state=structuredClone(state);state.setup.series.results[1]='a';release(true);await pending;
 assert.match(root.innerHTML,/Bekræftet vinder/);assert.equal(state.setup.game,1);
 await root.next.onclick();
 assert.deepEqual(calls[1],{type:'series-game',game:2});assert.equal(state.setup.game,2);
});

test('Undo sends null and a rejected save leaves the confirmed result intact',async()=>{
 const state=fixture(),root=mockRoot(),calls=[];state.setup.series.results[1]='a';
 mountSeriesControls({root,state,action:async(type,payload)=>{calls.push({type,...payload});return false;}});
 await root.undo.onclick();
 assert.deepEqual(calls,[{type:'series-result',game:1,winnerTeamId:null}]);
 assert.match(root.innerHTML,/Registreret: Blue Team vandt game 1/);
 assert.match(root.innerHTML,/Ændringen blev ikke gemt/);assert.match(root.innerHTML,/aria-busy="false"/);
});

test('A pending save cannot overwrite a remounted or disconnected series view',async()=>{
 const root=mockRoot(),state=fixture();let release;
 mountSeriesControls({root,state,action:()=>new Promise(resolve=>{release=resolve;})});
 const pending=root.winners[0].onclick();root.isConnected=false;
 root.innerHTML='new view';release(true);await pending;
 assert.equal(root.innerHTML,'new view');
});
