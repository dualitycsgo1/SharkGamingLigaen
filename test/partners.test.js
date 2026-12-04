import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderPartners,partnerDuration} from '../lhm/hud/partners.js';
import {renderHud} from '../lhm/hud/render.js';

test('Partner rotation visits each supplied brand once and retains all logo nodes',()=>{
 const active=html=>html.match(/partners__slide--([\w-]+) is-active/)[1];
 const ids=['esport-danmark','shark-ligaen','esportligaen'];
 for(let i=0;i<6;i++){
  const html=renderPartners({now:i*partnerDuration});
  assert.equal(active(html),ids[i%3]);
  assert.equal((html.match(/<img /g)||[]).length,3);
  assert.equal((html.match(/data-key="partner:/g)||[]).length,3);
 }
 assert.equal(active(renderPartners({now:partnerDuration-1})),ids[0]);
 assert.equal(active(renderPartners({now:NaN})),ids[0]);
});

test('Partner box stays present with the scoreboard and respects draft and hide controls',()=>{
 const context={blue:{name:'A',players:[]},red:{name:'B',players:[]},league:'1. Division',game:1,format:'Bo3'};
 const frame={context,telemetry:{status:'IN_PROGRESS',players:[]},server:'http://localhost:3000',now:0};
 assert.match(renderHud(frame),/class="partners"/);
 for(const options of [{settings:{scoreboard:true}},{variant:'scoreboard'}])assert.match(renderHud({...frame,...options}),/class="partners"/);
 for(const options of [{settings:{hidden:true}},{settings:{hide_partners:true}},{variant:'draft'}])assert.doesNotMatch(renderHud({...frame,...options}),/data-key="partners"/);
 assert.equal(renderHud({...frame,context:null}),'');
});
