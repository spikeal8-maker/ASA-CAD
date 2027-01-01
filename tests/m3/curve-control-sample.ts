import {parseCadDocument,type CadPartDocument,type CadSketchId} from '../../src';
import assert from 'node:assert/strict';
import type {CurveMode,CurveChange} from '../../src/contracts/sketchCurves';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {curvesOf} from '../../src/application/LegacyCurveControls';
import type {CadPoint2} from '../../src/contracts/sketch';
import {fixture} from './reference-fixture';

type Test=ReturnType<typeof fixture>;
export function change(t:Test,curve:CurveChange,index=0){
  const doc=t.doc(),s=doc.sketches[0],c=curvesOf(s,doc)[index];
  return commitPartEdit(t.app,doc,{id:'sketch.change',payload:{
    sketchId:s.id,entityIds:c.outputs,mode:'sketch.stretch',copy:false,picks:[],anchor:c.points[0],values:{},curve,
  }});
}
export const volume=(doc:CadPartDocument)=>Math.abs(doc.sketches[0].entities.reduce((v,e)=>{
  assert.ok(e.type==='line');const {from:a,to:b}=e.data;
  return v+a[0]*b[1]-b[0]*a[1];
},0))*5;

// A curved cap with a continuous contour, hand-editable crown and two straight shoulders.
export async function curvePlate(mode:CurveMode='sketch.controlSpline'):Promise<CadPartDocument>{
  const {run,app,save,build}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const points:CadPoint2[]=mode==='sketch.conic'?[[-20,0],[20,0],[0,16]]:[[-20,0],[-12,0],[0,18],[12,0],[20,0]];
    await run({id:'sketch.shape',payload:{mode,sketchId,points,segments:24,...mode==='sketch.conic'&&{size:.6}}});
    await run({id:'sketch.shape',payload:{mode:'sketch.polyline',sketchId,points:
      [[20,0],[30,0],[30,-15],[-30,-15],[-30,0],[-20,0]]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    await build();
    return parseCadDocument(save()) as CadPartDocument;
  }finally{app.dispose();}
}
