import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderHud} from '../lhm/hud/render.js';

const context={id:'match',game:1,format:'BO3',league:'Division',blue:{id:'b',name:'Blue',short:'BLU',score:1,players:[]},red:{id:'r',name:'Red',short:'RED',score:0,players:[]}};
const render=(metadata={},variant='')=>renderHud({context:{...context,...metadata},telemetry:null,server:'http://127.0.0.1:3000',settings:{hide_partners:true,hide_player_panels:true},variant});

test('Untrusted metadata cannot inject HTML through the game number in either HUD mode',()=>{
 const payload='<img src=x onerror=alert(document.domain)>';
 for(const variant of ['', 'draft']){
  for(const game of [payload,'</span><svg onload=alert(1)>',null,{},[],NaN,Infinity]){
   const html=render({game},variant);
   assert.match(html,/<span>GAME —<\/span>/);
   assert.doesNotMatch(html,/<img src=x|<svg|onerror=|onload=/);
  }
  assert.match(render({game:2},variant),/<span>GAME 2<\/span>/);
 }
});

test('Only supported bounded best-of formats control the number of series markers',()=>{
 for(const [format,expected]of [['BO1',1],['BO3',2],['BO5',3],['BO7',4],['BO9',5],[' bo5 ',3]]){
  const html=render({format});
  assert.equal([...html.matchAll(/data-key="series-\d+"/g)].length,expected*2,format);
  assert.equal([...html.matchAll(/class="won"/g)].length,1,format);
 }
});

test('Missing, malformed and excessively large series formats use a bounded BO3 graphic',()=>{
 for(const format of [undefined,null,'','BO0','BO2','BO11','BO99999999999','BO'+'9'.repeat(1000),'BO3<script>','3',{},[]]){
  for(const variant of ['', 'draft']){
   const html=render({format},variant);
   assert.equal([...html.matchAll(/data-key="series-\d+"/g)].length,4,String(format));
   assert.doesNotMatch(html,/<script>/);
  }
 }
});
