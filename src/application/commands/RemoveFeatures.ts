import type {CadFeatureId} from '../../contracts/ids';
import type {CadPartDocument} from '../../contracts/document';

/** Keep the base solid and every user sketch. A surviving reference must never
 * silently rebind to unrelated topology after removing its owning operation. */
export function removeFeatures(part:CadPartDocument,ids:CadFeatureId[]){
  const removed=new Set(ids);
  if(!removed.size||!Array.isArray(ids)||ids.some(id=>!part.features.slice(1).some(f=>f.id===id)))
    throw Error('Выберите операции после исходного тела');
  const features=part.features.filter(f=>!removed.has(f.id));
  const owned=new Set(part.stableReferences.filter(r=>r.ownerFeatureId&&removed.has(r.ownerFeatureId)).map(r=>r.id as string));
  for(const s of part.sketches)if(owned.has(s.support))
    throw Error('Операция служит опорой эскиза «'+s.name+'»');
  for(const f of features)if(f.inputReferences.some(r=>owned.has(r)))
    throw Error('Выберите также зависимую операцию «'+f.name+'»');
  const used=new Set<string>([...features.flatMap(f=>f.inputReferences),...part.sketches.map(s=>s.support)]);
  const unneeded=new Set(part.features.filter(f=>removed.has(f.id)).flatMap(f=>f.inputReferences).filter(r=>!used.has(r)));
  part.stableReferences=part.stableReferences.filter(r=>!owned.has(r.id)&&!unneeded.has(r.id));
  part.features=features;
  return {ok:true,changed:true};
}
