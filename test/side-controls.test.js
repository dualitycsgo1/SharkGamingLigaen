import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sideView,sideSwapPayload,renderSideControls,mountSideControls} from '../public/side-controls.js';

const fixture=()=>({revision:2,setup:{leagueId:'liga',matchId:'match',game:2,lol:{game:2,swapSides:false,blue:{id:'a',name:'Alpha',score:1},red:{id:'b',name:'Bravo',score:0}},series:{format:'BO3',teamIds:['a','b'],results:{1:'a'}}},preview:{studio:{selection:{leagueId:'liga',matchId:'match'},swapSides:false,team1:'Alpha',team2:'Bravo',score1:1,score2:0,game:2,source:'bridge',follow:true,room:'room',bluePicks:['Ahri','','','',''],redPicks:['Jinx','','','',''],blueBans:['Lux','','','',''],redBans:['Brand','','','','']}}});
function mockRoot(){
 return {dataset:{},isConnected:true,html:'',button:null,set innerHTML(value){this.html=value;this.button=value.includes('data-swap-sides')?{}:null;},get innerHTML(){return this.html;},querySelector(selector){assert.equal(selector,'[data-swap-sides]');return this.button;}};
}

test('Side display follows current side assignments while team IDs and scores stay attached to their team',()=>{
 const state=fixture();
 assert.deepEqual(sideView(state),{blue:state.setup.lol.blue,red:state.setup.lol.red,game:2,available:true});
 let html=renderSideControls(state,{activeMatch:true});
 assert.match(html,/Aktiv kamp · Blue \/ Red · Game 2/);assert.match(html,/--blue" data-side-team="a"/);assert.match(html,/--red" data-side-team="b"/);
 [state.setup.lol.blue,state.setup.lol.red]=[state.setup.lol.red,state.setup.lol.blue];
 html=renderSideControls(state);assert.match(html,/--blue" data-side-team="b"/);assert.match(html,/--red" data-side-team="a"/);
 assert.equal(sideView(state).red.score,1);assert.deepEqual(state.setup.series.results,{1:'a'});
});

test('Swap reuses Studio stage and changes only orientation, preserving all draft slots, game, source and scores',()=>{
 const state=fixture(),before=structuredClone(state),payload=sideSwapPayload(state);
 assert.equal(payload.channel,'studio');assert.equal(payload.scene.swapSides,true);
 assert.deepEqual({...payload.scene,swapSides:false},before.preview.studio);assert.deepEqual(state,before);
 payload.scene.bluePicks[0]='Leona';assert.equal(state.preview.studio.bluePicks[0],'Ahri');
 state.preview.studio.swapSides=true;assert.equal(sideSwapPayload(state).scene.swapSides,false);
});

test('An unrelated Studio preview cannot accidentally swap a different match',()=>{
 const state=fixture();state.preview.studio.selection.matchId='different';
 assert.equal(sideView(state).available,false);assert.throws(()=>sideSwapPayload(state),/aktive kamp/);
 assert.match(renderSideControls(state),/data-swap-sides disabled/);
 assert.equal(renderSideControls({}), '');assert.throws(()=>sideSwapPayload({}),/aktive kamp/);
});

test('Team names and returned error text are escaped in both Setup and Series side controls',()=>{
 const state=fixture();state.setup.lol.blue.name='<img src=x onerror=alert(1)>';state.setup.lol.blue.id='a" onclick="bad()';
 const html=renderSideControls(state,{error:'<script>bad()</script>',activeMatch:true});
 assert.doesNotMatch(html,/<img|<script|" onclick="/);assert.match(html,/&lt;img/);assert.match(html,/&lt;script/);assert.match(html,/a&quot; onclick=&quot;/);
 assert.match(html,/Gælder straks i HUD/);assert.match(html,/Studio-grafikker opdateres ved TAKE/);
});

test('Setup swap reads the latest state at click, waits for confirmation and ignores double clicks',async()=>{
 let state=fixture(),release;const calls=[],root=mockRoot();
 mountSideControls({root,state,getState:()=>state,action:(type,payload)=>{calls.push({type,...payload});return new Promise(resolve=>{release=resolve;});}});
 state=structuredClone(state);state.preview.studio.redPicks[1]='Teemo';
 const button=root.button,pending=button.onclick();button.onclick();
 assert.equal(calls.length,1);assert.equal(calls[0].type,'stage');assert.equal(calls[0].channel,'studio');assert.equal(calls[0].scene.redPicks[1],'Teemo');
 assert.match(root.html,/aria-busy="true"/);assert.match(root.html,/--blue" data-side-team="a"/);
 [state.setup.lol.blue,state.setup.lol.red]=[state.setup.lol.red,state.setup.lol.blue];state.preview.studio.swapSides=true;
 release(true);await pending;
 assert.match(root.html,/aria-busy="false"/);assert.match(root.html,/--blue" data-side-team="b"/);assert.deepEqual(state.setup.series.results,{1:'a'});
});

test('A rejected swap keeps the confirmed assignment and cannot replace a disconnected Setup view',async()=>{
 const state=fixture(),root=mockRoot();
 mountSideControls({root,state,action:async()=>false});await root.button.onclick();
 assert.match(root.html,/ikke bekræftet/);assert.match(root.html,/--blue" data-side-team="a"/);
 let release;mountSideControls({root,state,action:()=>new Promise(resolve=>{release=resolve;})});const pending=root.button.onclick();
 root.isConnected=false;root.innerHTML='next view';release(true);await pending;assert.equal(root.html,'next view');
});

test('Setup and Series expose the same swap controls without leaving the old hidden Studio-tools button',()=>{
 const production=readFileSync(new URL('../public/production-controls.js',import.meta.url),'utf8');
 const series=readFileSync(new URL('../public/series-controls.js',import.meta.url),'utf8');
 assert.match(production,/data-setup-sides/);assert.match(production,/mountSideControls\(/);
 assert.doesNotMatch(production,/id="swap-sides"|querySelector\('#swap-sides'\)/);
 assert.match(series,/renderSideControls\(state,\{busy\}\)/);
 assert.match(series,/run\('stage',\(\)=>sideSwapPayload\(getState\(\)\)\)/);
});
