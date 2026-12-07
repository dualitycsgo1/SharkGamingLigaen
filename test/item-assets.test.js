import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {itemInfo} from '../lhm/hud/items.js';
import {itemCatalog,itemPatch} from '../lhm/hud/item-catalog.js';

test('Every bundled item points to an existing local sprite and a complete crop within that image',()=>{
 assert.match(itemPatch,/^\d+\.\d+\.\d+$/);assert.ok(Object.keys(itemCatalog).length>100);
 const sizes=new Map();
 for(const [id,entry]of Object.entries(itemCatalog)){
  assert.equal(itemInfo(Number(id)),entry);assert.ok(entry.name.length>0&&entry.name.length<=150);
  assert.match(entry.icon,/^assets\/items\/item\d+\.png$/);
  if(!sizes.has(entry.icon)){
   const bytes=readFileSync(new URL('../lhm/hud/'+entry.icon,import.meta.url));
   assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   sizes.set(entry.icon,{width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)});
  }
  const size=sizes.get(entry.icon);
  assert.equal(entry.width,48);assert.equal(entry.height,48);
  assert.ok(entry.x>=0&&entry.y>=0&&entry.x+entry.width<=size.width&&entry.y+entry.height<=size.height);
 }
 assert.ok(itemInfo(1001));assert.ok(itemInfo(2003));assert.ok(itemInfo(3340));
});
test('Unknown or malformed item IDs cannot select an image',()=>{
 for(const id of [null,undefined,NaN,Infinity,-1,0,1.5,'1001','constructor','__proto__',2147483647])assert.equal(itemInfo(id),null);
});
