import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import { projectSketch } from '../../src/application/SketchProjection';
import { facesOf, surfacePaths } from '../../src/application/SketchSurfaceCurves';
import { xyz } from '../../src/contracts/construction/geometry';
import { shapeGeometry } from '../../src/application/SketchShapeGeometry';
import { originPlaneFrame, sketchPlaneFrame } from '../../src/contracts/sketchWorkplane';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';
import { box, fixture, near, source } from './reference-fixture';

const {app,run,doc,save,build,core}=fixture();
try{
  await run(source(box()));
  await build(24000);
  const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
  const xy=originPlaneFrame('XY');
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  const faces=facesOf(model);
  const top=faces.find(f=>f.frame.normal[2]>.99)!;
  assert.ok(top&&top.flat);
  await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.polyline',points:[[-40,0],[40,0]]}});
  const line=doc().sketches[0].entities[0];
  for(const mode of ['sketch.projectSurface','sketch.intersectionCurve','sketch.isoCurve'] as const){
    const paths=surfacePaths(mode,mode==='sketch.intersectionCurve'?faces:[top],xy,line,.25);
    assert.equal(paths.length,1);
    const path=paths[0];
    if(mode==='sketch.intersectionCurve'){
      assert.ok(path.length>=5);assert.deepEqual(path[0],path.at(-1));
      assert.ok(path.some(p=>p[2]===0)&&path.some(p=>p[2]===10));
    }else{
      assert.equal(path.length,2);
      near(Math.abs(path[0][0]-path[1][0]),60);
      for(const p of path){near(p[2],10);near(p[1],mode==='sketch.isoCurve'?-10:0);}
    }
    const values=[path.map(xyz).join('; ')];
    await run({id:'feature.construction',payload:{op:'create',tool:'chain',values,name:mode}});
    const opened=parseCadDocument(save());
    assert.ok(opened.kind==='part');
    assert.deepEqual(opened.constructions?.at(-1)?.values,values);
    await app.undo();
    console.log('PASS',mode,path.length);
  }
  await app.undo();
  for(const mode of ['sketch.project','sketch.section','sketch.include','sketch.spun'] as const){
    const outlines=projectSketch(mode,model,xy);
    const pts=outlines.flat();
    assert.ok(pts.length>3,mode);
    const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
    near(Math.max(...xs)-Math.min(...xs),mode==='sketch.spun'?Math.hypot(30,10):60);
    near(Math.max(...ys)-Math.min(...ys),40);
    const payload={sketchId,mode,outlines,construction:true,points:[]};
    const edges=shapeGeometry(payload);
    assert.ok(edges.every(e=>e.type==='line'&&e.data.construction));
    const prior=save();
    await run({id:'sketch.shape',payload});
    const after=save();
    const opened=parseCadDocument(after);
    assert.ok(opened.kind==='part'&&opened.sketches[0].entities.length===edges.length);
    await app.undo();assert.equal(save(),prior);
    await app.redo();assert.equal(save(),after);
    await app.undo();
    console.log('PASS',mode,edges.length);
  }
  assert.equal(projectSketch('sketch.include',model,sketchPlaneFrame([0,0,1],[0,0,5])).length,0);
  assert.equal(projectSketch('sketch.section',model,sketchPlaneFrame([1,1,1],[0,0,5])).length,1);
  assert.equal(projectSketch('sketch.section',model,sketchPlaneFrame([0,0,1],[0,0,15])).length,0);
  console.log('PASS inclined plane and outside intersections');
}finally{app.dispose();}
