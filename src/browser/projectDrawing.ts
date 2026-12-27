import type { Point } from '../contracts/drafting';
import { projectDrawing, type ViewPlane } from '../application/drawingViews';
import { sectionModelMm } from '../application/SheetSection';
import type { CadPartDocument } from '../contracts/document';
import { BrowserPartRuntimeAdapter } from './BrowserPartRuntimeAdapter';

/** Demand-load the existing solver and kernel only on explicit request for a saved part. */
export async function makeView(doc:CadPartDocument,view:ViewPlane|'standard',origin:Point,level:number,space:number) {
  return projectDrawing(await previewSolid(doc),view,origin,level,space,doc.units);
}

export async function previewSection(doc:CadPartDocument,deflection=.05) {
  return sectionModelMm(await previewSolid(doc,deflection),doc.units);
}

export async function previewSolid(doc:CadPartDocument,deflection=.05) {
  const adapter=new BrowserPartRuntimeAdapter();
  try{
    const result=await adapter.recompute(doc);
    if(!result.ok){
      const message=result.diagnostics.find(d=>d.severity==='error')?.message;
      throw Error(message&&/^(Глубина|Контур|Для выреза)/.test(message)?message:'Не удалось построить деталь. Проверьте контуры и расстояние');
    }
    const model=adapter.getRenderModel(doc,{deflection});
    if(!model?.meshes.length)throw Error('В выбранном проекте нет объёмного тела');
    return model;
  } finally {adapter.dispose();}
}
