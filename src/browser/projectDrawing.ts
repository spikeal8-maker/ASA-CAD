import { projectDrawing } from '../application/drawingViews';
import type { CadPartDocument } from '../contracts/document';
import { BrowserPartRuntimeAdapter } from './BrowserPartRuntimeAdapter';

/** Demand-load the existing solver and kernel only on explicit request for a saved part. */
export async function makeView(doc:CadPartDocument,...args:Parameters<typeof projectDrawing> extends [unknown,...infer T]?T:never) {
  const adapter=new BrowserPartRuntimeAdapter();
  try{
    const result=await adapter.recompute(doc);
    if(!result.ok)throw Error('Не удалось перестроить сохранённую деталь');
    const model=adapter.getRenderModel(doc,{deflection:.05});
    if(!model?.meshes.length)throw Error('В выбранном проекте нет объёмного тела');
    return projectDrawing(model,...args);
  } finally {adapter.dispose();}
}
