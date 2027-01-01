import initCascade from 'opencascade.js';
import type {CadPartDocument} from '../contracts/document';
import {OpenCascadePartRuntime} from '../runtime/OpenCascadePartRuntime';
import {OpenCascadePartRenderAdapter} from '../runtime/OpenCascadePartRenderAdapter';
import {SolvedSketchPartRuntimeAdapter} from '../runtime/SolvedSketchPartRuntimeAdapter';
import {BrowserSketchSolverAdapter} from './BrowserSketchSolverAdapter';
import {boundarySegments} from '../web/viewport/ViewportBoundaries';

// One initialisation per short-lived worker. The scheduler submits one request
// at a time, so an OCC document and its solver can always be disposed here.
const cascade=initCascade();
export async function displayExact(part:CadPartDocument,edit?:import('../contracts/commands').CadCommandMap['feature.editParameter']){
  const core=new OpenCascadePartRuntime(await cascade);
  const solved=new SolvedSketchPartRuntimeAdapter(core,new BrowserSketchSolverAdapter());
  try{
    if(edit){
      const {operationPreview}=await import('../application/OperationPreview');
      part=await operationPreview(part,edit,solved);
    }
    if(!(await solved.recompute(part)).ok)throw Error('Recompute failed');
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(part);
    if(!model)throw Error('No renderable model');
    return model.meshes.map(mesh=>{
      const {meshId,positions,normals,indices}=mesh;
      if(indices.length>6000000)throw Error('Preview triangle limit');
      return {meshId,positions,normals,indices,edges:boundarySegments(mesh).positions};
    });
  }finally{solved.dispose();}
}
