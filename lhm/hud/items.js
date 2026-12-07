import {itemCatalog} from './item-catalog.js';

// Only catalogued numeric IDs can select a local image; API text/URLs cannot.
export function itemInfo(itemID){
 return Number.isSafeInteger(itemID)&&itemID>0&&itemID<=2147483647&&Object.hasOwn(itemCatalog,itemID)?itemCatalog[itemID]:null;
}
