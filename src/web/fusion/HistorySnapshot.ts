import type {CadPartDocument} from '../../contracts/document';

// Keep later references intact for document validation. Rebuild only the
// visible prefix. No operation on this disposable document enters undo.
export function historySnapshot(part:Readonly<CadPartDocument>,step:number):CadPartDocument{
  if(!Number.isInteger(step)||step<1||step>part.features.length)throw Error('Неверный шаг истории');
  const snapshot=structuredClone(part);
  const later=snapshot.features.slice(step);
  if(!later.length)return snapshot;
  for(const feature of later)feature.suppressed=true;
  // The preview worker validates its input. A projection cannot keep a live
  // link to a future operation. Freeze its existing geometry in this copy.
  const future=new Set(later.map(f=>f.id));
  for(const s of snapshot.sketches){
    if(s.projections)s.projections=s.projections.filter(link=>!future.has(link.owner));
  }
  for(const c of snapshot.constructions??[]){
    if(c.link?.owner&&future.has(c.link.owner))delete c.link;
  }
  return snapshot;
}
