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
