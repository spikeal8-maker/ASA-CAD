import type { CadPartDocument } from '../contracts/document';
import type { CadRuntimeAdapter } from '../contracts/runtime';
import { OpenCascadePartRuntime } from './OpenCascadePartRuntime';
import { OpenCascadePartRenderAdapter } from './OpenCascadePartRenderAdapter';

/** A projection may be consumed by the next solid feature. Rendering the complete
 * model would create a feedback loop. Isolate OCC shape ownership as well. */
export async function renderSource(delegate:CadRuntimeAdapter,doc:CadPartDocument){
  if(!(delegate instanceof OpenCascadePartRuntime))throw Error('Ядро не поддерживает проекцию');
  const runtime=new OpenCascadePartRuntime((delegate as unknown as {oc:unknown}).oc);
  try{
    const result=await runtime.recompute(doc);
    if(!result.ok)throw Error(result.diagnostics[0]?.message??'Ошибка перестроения источника');
    const model=new OpenCascadePartRenderAdapter(runtime).getRenderModel(doc);
    if(!model)throw Error('Тело проекции недоступно');
    return model;
  }finally{runtime.dispose();}
}
