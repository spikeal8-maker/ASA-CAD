import initCascade from 'opencascade.js';
import {positionAt} from '../application/InspectionPositions';
import type {InspectionRequest,CheckResponse} from '../contracts/assemblyInspection';
import {inspectAssembly} from '../runtime/AssemblyInspection';
import {BrowserSketchSolverAdapter} from './BrowserSketchSolverAdapter';

// The caller owns a dedicated worker and can terminate an expensive Boolean
// immediately. No B-Rep handles cross the worker boundary.
const reply=(msg:CheckResponse)=>self.postMessage(msg);
self.onmessage=async({data:{assembly,options}}:MessageEvent<InspectionRequest>)=>{
  try{
    const at=positionAt(assembly,options.travel);
    const result=await inspectAssembly(await initCascade(),()=>new BrowserSketchSolverAdapter(),
      assembly,options,at,progress=>reply({progress}));
    reply({result});
  }catch(e){reply({error:e instanceof Error?e.message:'Не удалось проверить геометрию сборки'});}
};
