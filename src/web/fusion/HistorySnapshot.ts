import type {CadPartDocument} from '../../contracts/document';

// Keep later references intact for document validation. Rebuild only the
// visible prefix. No operation on this disposable document enters undo.
export function historySnapshot(part:Readonly<CadPartDocument>,step:number):CadPartDocument{
  if(!Number.isInteger(step)||step<1||step>part.features.length)throw Error('Неверный шаг истории');
  const snapshot=structuredClone(part);
  for(const feature of snapshot.features.slice(step))feature.suppressed=true;
  return snapshot;
}
