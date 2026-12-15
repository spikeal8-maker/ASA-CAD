import { projectDrawing } from '../application/drawingViews';
import type { CadPartDocument } from '../contracts/document';
import { BrowserPartRuntimeAdapter } from './BrowserPartRuntimeAdapter';

/** Demand-load the existing solver and kernel only on explicit request for a saved part. */
export async function makeView(doc:CadPartDocument,...args:Parameters<typeof projectDrawing> extends [unknown,...infer T]?T:never) {
  return projectDrawing(await previewSolid(doc),...args);
}

export async function previewSolid(doc:CadPartDocument) {
  const adapter=new BrowserPartRuntimeAdapter();
  try{
    const result=await adapter.recompute(doc);
    if(!result.ok){
      const message=result.diagnostics.find(d=>d.severity==='error')?.message;
      throw Error(message&&/^(Глубина|Контур|Для выреза)/.test(message)?message:'Не удалось построить деталь. Проверьте контуры и расстояние');
    }
    const model=adapter.getRenderModel(doc,{deflection:.05});
    if(!model?.meshes.length)throw Error('В выбранном проекте нет объёмного тела');
    return model;
  } finally {adapter.dispose();}
}
