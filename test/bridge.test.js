import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const context=vm.createContext({URL,module:{exports:{}}});vm.runInContext(readFileSync(new URL('../extension/extract.js',import.meta.url),'utf8'),context);
const {extractDraft}=context.module.exports;
function fixture(missing=false){const map=new Map();const node=(label,text=label)=>({getClientRects:()=>[1],getAttribute:k=>k==='aria-label'?label:null,textContent:text,querySelector:()=>null});map.set('#blue-team-name',[node('Blue')]);map.set('#red-team-name',[node('Red')]);map.set('#step-name',[node('Waiting for drafters')]);for(const side of ['blue','red'])for(const kind of ['pick','ban'])for(let i=1;i<=5;i++){if(missing&&side==='red'&&kind==='pick'&&i===5)continue;map.set(`[data-testid="mobile-${side}-${kind}-${i}"]`,[node(side==='blue'&&kind==='ban'&&i===4?'Ahri':'Empty slot')]);}return{querySelectorAll:s=>map.get(s)||[]};}
test('visible DOM bridge reads numbered mobile slots, not visual row order',()=>{const p=extractDraft(fixture(),'https://drafter.lol/draft/X3MGLG_S?game=1');assert.equal(p.room,'X3MGLG_S');assert.equal(p.data.blueBans[3],'Ahri');assert.equal(p.data.blueBans[0],'');assert.equal(p.data.redPicks.length,5);});
test('missing layout fails closed instead of erasing the broadcast',()=>assert.equal(extractDraft(fixture(true),'https://drafter.lol/draft/X3MGLG_S?game=1'),null));
