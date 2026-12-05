export const HUD_TOGGLE_FIELDS=Object.freeze(['scoreboard','draft','hidden','hide_player_panels','hide_partners','hide_objective_timers']);
const known=field=>typeof field==='string'&&HUD_TOGGLE_FIELDS.includes(field);

export function createHudControls(){
 let configuration=Object.fromEntries(HUD_TOGGLE_FIELDS.map(field=>[field,false]));
 const panelValues=new Map(),overrides=new Map();
 const getSettings=()=>({...configuration,...Object.fromEntries(overrides)});

 return {
  getSettings,
  applyConfig(value){
   if(!value||typeof value!=='object'||Array.isArray(value))return getSettings();
   const next={...configuration,...value};
   for(const field of HUD_TOGGLE_FIELDS){
    if(!Object.hasOwn(value,field))continue;
    if(typeof value[field]!=='boolean'){next[field]=configuration[field];continue;}
    // LHM sends the complete form even when only a URL changed. A local toggle
    // survives unchanged checkboxes; an actual checkbox change takes precedence.
    // The first config establishes the baseline without undoing an early hotkey.
    if(panelValues.has(field)&&panelValues.get(field)!==value[field])overrides.delete(field);
    panelValues.set(field,value[field]);
   }
   configuration=next;
   return getSettings();
  },
  toggle(action){
   if(!known(action))return false;
   overrides.set(action,!getSettings()[action]);
   return true;
  },
  applyAction(action,value){
   const field=action==='hide'?'hidden':action;
   if(!known(field)||!['show','hide',true,false].includes(value))return false;
   overrides.set(field,value==='show'||value===true);
   return true;
  }
 };
}
