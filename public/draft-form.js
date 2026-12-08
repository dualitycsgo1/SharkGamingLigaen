import {draftPickLocks} from './draft-clock.js';

const imports=new WeakMap();
const sides=['blue','red'];

// Metadata is not a form input. Keep confirmed imported picks associated with
// their champion and selected game, so subsequent manual edits cannot inherit it.
export function writeDraftImport(form,data){
 for(const key of ['team1','team2','phase'])if(form.elements[key])form.elements[key].value=data[key];
 for(const side of sides)for(const kind of ['Picks','Bans']){
  const key=side+kind;
  data[key].forEach((value,index)=>{if(form.elements[key+index])form.elements[key+index].value=value;});
 }
 form.elements.source.value='manual';
 imports.set(form,{room:form.elements.room.value,game:Number(form.elements.game.value),draftObservedAt:data.draftObservedAt,
  ...Object.fromEntries(sides.flatMap(side=>[[side+'Picks',[...data[side+'Picks']]],[side+'PickLocks',draftPickLocks(data[side+'PickLocks'],data[side+'Picks'])]]))});
}

export function readDraftFormLocks(form,scene,previous){
 const imported=imports.get(form);
 const source=scene.source==='manual'&&imported?.room===scene.room&&imported.game===scene.game?imported:
  scene.source===previous?.source&&scene.room===previous?.room&&scene.game===previous?.game?previous:null;
 return {draftObservedAt:source?.draftObservedAt||0,...Object.fromEntries(sides.map(side=>{
  const key=side+'Picks',locks=draftPickLocks(source?.[side+'PickLocks'],source?.[key]);
  return [side+'PickLocks',locks.map((flag,index)=>source?.[key]?.[index]===scene[key][index]?flag:null)];
 }))};
}
