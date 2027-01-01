import type {CadFeatureId} from '../../contracts/ids';
import {validateCadDocument,type CadPartDocument} from '../../contracts/document';
import {removalBlocker} from '../../contracts/featureHistory';

/** Keep the base solid and every user sketch. A surviving reference must never
 * silently rebind to unrelated topology after removing its owning operation. */
export function removeFeatures(part:CadPartDocument,ids:CadFeatureId[]){
  const removed=new Set(ids);
  if(!removed.size||!Array.isArray(ids)||removed.has(part.features[0]?.id)||ids.some(id=>!part.features.some(f=>f.id===id)))
    throw Error('Выберите операции после исходного тела');
  const features=part.features.filter(f=>!removed.has(f.id));
  if(part.features.length-features.length!==removed.size)throw Error('В истории повторяется идентификатор операции');
  const reason=removalBlocker(part,removed);
  if(reason)throw Error(reason);
  const owned=new Set(part.stableReferences.filter(r=>r.ownerFeatureId&&removed.has(r.ownerFeatureId)).map(r=>r.id as string));
  const used=new Set<string>([...features.flatMap(f=>f.inputReferences),...part.sketches.map(s=>s.support)]);
  const unneeded=new Set(part.features.filter(f=>removed.has(f.id)).flatMap(f=>f.inputReferences).filter(r=>!used.has(r)));
  const stableReferences=part.stableReferences.filter(r=>!owned.has(r.id)&&!unneeded.has(r.id));
  validateCadDocument({...part,features,stableReferences});
  part.stableReferences=stableReferences;
  part.features=features;
  return {ok:true,changed:true};
}
