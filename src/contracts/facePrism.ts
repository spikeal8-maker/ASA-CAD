import type { CadFeature, CadPartDocument } from './document';
import {objectsOf} from './objects';

/** A flat face of a single source can drive a prism while retaining its
 * generator. Do not bypass a lock or infer a target inside a collection. */
export function facePrismTarget(part: Readonly<CadPartDocument>) {
  if (part.units !== 'mm' || !part.bodies.some(body => body.visible)) return;
  const source = part.features.filter(item => !item.suppressed).at(-1);
  if(source?.type==='objects'){
    const items=objectsOf(part);
    if(items?.length!==1)return;
    const item=items[0];
    if(item.children||item.hidden||item.locked||item.shape.cut)return;
  }
  return source;
}

export function prismError(offset: number) {
  if (!Number.isFinite(offset) || Math.abs(offset) < .001 || Math.abs(offset) > 100000)
    return 'Задайте смещение от 0,001 до 100 000 мм в любую сторону';
}

export function validateFaceEdit(part:Readonly<CadPartDocument>,f:CadFeature,index:number){
  const op=f.parameters.operation,ids=f.inputReferences;
  if(op==='split'||op==='silhouette'){
    const {axis,offset}=f.parameters;
    if(!Array.isArray(ids)||ids.length!==1||!(axis===0||axis===1||axis===2)||
      typeof offset!=='number'||!Number.isFinite(offset)||Math.abs(offset)>1e5||op==='silhouette'&&offset!==0)
      throw Error('Для разделения укажите грань, ось и допустимое смещение.');
  }else if(op!=='remove'&&op!=='replace')throw Error('Неизвестный способ изменения граней');
  if(!Array.isArray(ids)||ids.length===0||ids.length>32||new Set(ids).size!==ids.length)
    throw Error('Выберите от одной до 32 различных граней');
  if(op==='replace'&&ids.length!==2)throw Error('Укажите исходную и опорную грани.');
  for(const id of ids){
    const ref=part.stableReferences.find(v=>v.id===id);
    if(ref?.locator?.kind!=='face'||!part.features.some((source,n)=>n<index&&source.id===ref.ownerFeatureId))
      throw Error('Потеряна ссылка на грань.');
    if(op==='replace'&&ref.locator.surf!=='plane'&&!(id===ids[1]&&ref.locator.surf==='cylinder'))
      throw Error('Для замены выберите плоскую грань, затем опорную плоскость или цилиндр');
  }
}

export function validateFacePrism(part: Readonly<CadPartDocument>, feature: CadFeature, index: number) {
  const ids = feature.inputReferences;
  if (!Array.isArray(ids) || ids.length !== 1) throw Error('Нужна одна плоская грань');
  const ref = part.stableReferences.find(item => item.id === ids[0]);
  if (ref?.locator?.kind !== 'face' || ref.locator.surf !== 'plane') throw Error('Выберите плоскую грань');
  if (!part.features.some((source, n) => n < index && source.id === ref.ownerFeatureId)) {
    throw Error('Не найдена исходная операция для смещения грани');
  }
  const error = prismError(feature.parameters.offset as number);
  if (error) throw Error(error);
}
