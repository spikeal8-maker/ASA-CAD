import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, serializeCadDocument,
  type CadPartDocument,
} from '../../src';
import type { Block } from '../../src/contracts/objects';
import type { V3 } from '../../src/contracts/spatial';
import { measureSolidFace } from '../../src/runtime/OpenCascadeMeasure';

const oc=await initOpenCascade();
export const evidence=(name:string,project:string)=>{
  const dir=process.env.ASA_HISTORY_KERNEL_EVIDENCE;
  if(dir)writeFileSync(join(dir,name+'.asa-cad.json'),project);
};
export const box=(width=60,height=10,x=0):Block=>({
  id:'source',name:'Пластина',color:'#ca282b',z:0,
  shape:{kind:'box',width,length:40,height,x,y:0,wall:2,angle:0,cut:false},
});
export const source=(...objects:Block[])=>({id:'feature.objects' as const,payload:{objects}});
export const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<.0001,a+' ≠ '+b);
export function fixture(document=createEmptyCadDocument('part',{title:'Сохранение привязок'})){
  const core=new OpenCascadePartRuntime(oc);
  const runtime=new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime());
  const app=new CadApplicationImpl(document,runtime);
  const area=(point:V3)=>measureSolidFace(runtime.getMeasurementShape(),{point}).area;
  const doc=()=>app.getDocument() as CadPartDocument;
  const save=()=>serializeCadDocument(doc());
  const run=async(cmd:Parameters<typeof app.execute>[0])=>{
    const r=await app.execute(cmd);
    assert.ok(r.ok,r.error?.message);
    return r.createdIds?.[0];
  };
  const build=async(volume?:number)=>{
    await run({id:'document.rebuild',payload:{}});
    if(volume!==undefined)near(core.getLastAnalysis()!.volume,volume);
  };
  const pick=(point:V3,kind:'edge'|'face'='edge')=>({
    sourceFeatureId:doc().features.at(-1)!.id,kind,point,semanticRole:kind==='face'?'sketch-support-face':'blend',
  });
  return {app,doc,save,run,build,pick,area,core,runtime,view:()=>runtime.getMeasurementShape()!};
}
