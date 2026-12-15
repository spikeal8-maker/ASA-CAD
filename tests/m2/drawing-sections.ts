import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {OpenCascadePartRuntime,PlaneGCSSketchSolverRuntime,SolvedSketchPartRuntimeAdapter} from '../../src';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {meshSection} from '../../src/web/kompas/drawing/meshSection';
import {drawingContours,interiorLoops} from '../../src/application/DrawingContours';
import {projectionSolid} from '../../src/application/ProjectionSolid';
import type {DraftEntity,Point} from '../../src/contracts/drafting';
import {createCadId,type CadDraftId} from '../../src/contracts/ids';

const entity=(type:'rectangle'|'circle',...points:Point[]):DraftEntity=>({
  type,points,id:createCadId<CadDraftId>('draft'),style:'main'
});
const base=entity('rectangle',[30,30],[110,80]),front=entity('rectangle',[30,100],[110,140]);
const {loops}=drawingContours([base,front,entity('circle',[85,50],[89,50]),entity('circle',[55,115],[60,115])]);
const view=(g:DraftEntity)=>{
  const outer=loops.find(l=>l.sources.has(g))!;
  return {outer,holes:interiorLoops(loops,outer).holes};
};
const views={top:view(base),front:view(front)};
const part=projectionSolid('Сечение',views,new Map([
  [views.top.holes[0],{entrySide:'max' as const,depth:18,bottom:'cone' as const,coneAngle:90}],
  [views.front.holes[0],{entrySide:'max' as const,depth:9,bottom:'sphere' as const}]
]));
const core=new OpenCascadePartRuntime(await initOpenCascade());
const runtime=new SolvedSketchPartRuntimeAdapter(core,new PlaneGCSSketchSolverRuntime());
try{
  const result=await runtime.recompute(part);
  assert.ok(result.ok,JSON.stringify(result.diagnostics));
  const model=new OpenCascadePartRenderAdapter(core).getRenderModel(part,{deflection:.05})!;
  for(const axis of [1,0,2] as const){
    const sample=meshSection(model,axis,0);
    for(let i=0;i<=400;i++){
      const offset=sample.low+(sample.high-sample.low)*i/400;
      const section=meshSection(model,axis,offset);
      assert.equal(section.open,'','open seam at '+'XYZ'[axis]+'='+offset);
      assert.match(section.paths,/^M.+Z$/,'empty section at '+'XYZ'[axis]+'='+offset);
      assert.ok(section.box.every(Number.isFinite));
    }
  }
  console.log('PASS 1203 closed mesh sections in three planes, including both range limits');
}finally{runtime.dispose();}