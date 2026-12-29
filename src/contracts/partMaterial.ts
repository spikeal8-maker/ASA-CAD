import type {CadPartDocument} from './document';

/** One uniform density per part. Values are in g/cm³ regardless of model units. */
export type PartMaterial={name:string;density:number};
export function normalizeMaterial(value:PartMaterial):PartMaterial{
  const name=typeof value?.name==='string'?value.name.trim():'';
  if(!name||name.length>96)throw Error('Введите название материала до 96 символов');
  const density=value.density;
  if(!Number.isFinite(density)||density<=0||density>1000)throw Error('Укажите плотность от 0 до 1000 г/см³, исключая ноль');
  return {name,density};
}
export function checkLibrary(rows:PartMaterial[]){
  if(!Array.isArray(rows)||rows.length>64)throw Error('В библиотеке проекта доступно до 64 материалов');
  const validated=rows.map(normalizeMaterial);
  if(new Set(validated.map(m=>m.name.toLowerCase())).size!==rows.length)throw Error('Названия материалов должны быть уникальными');
  return validated;
}
export function libraryOf(part:Readonly<CadPartDocument>):PartMaterial[]{
  const data=part.metadata?.materialLibrary;
  if(typeof data==='string')try{return checkLibrary(JSON.parse(data));}catch{return [];}
  return [];
}
export function materialOf(part?:Readonly<CadPartDocument>|null):PartMaterial|undefined{
  const {physicalMaterial:name,densityGcm3:density}=part?.metadata??{};
  if(typeof name==='string'&&name.trim()&&typeof density==='number'&&Number.isFinite(density)&&density>0)
    return {name,density};
}
