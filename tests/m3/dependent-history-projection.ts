import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {projectSketch} from '../../src/application/SketchProjection';
import {projectionBox} from '../../src/application/ProjectionRefresh';
import {projectedCurves} from '../../src/application/ProjectedCurves';
import {planHistoryMove} from '../../src/contracts/featureHistory';
import {originPlaneFrame} from '../../src/contracts/sketchWorkplane';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {boss} from './dependent-history-sample';
import {fixture} from './reference-fixture';

// Project either the four edges of the left boss or all visible outlines.
// The right boss must not be added silently to an earlier full projection.
for(const subset of [true,false]){
  const {app,doc,core,run,save,build}=fixture();
  try{
    await run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
    await run(boss(-24,24,20));await build(42624);
    const featureId=doc().features[1].id;
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const frame=originPlaneFrame('XY'),mode='sketch.project';
    const outlines=projectSketch(mode,model,frame);
    const input={sketchId,mode,points:[],outlines,construction:!subset} as const;
    const left=projectedCurves(input,model,frame,-1).filter(e=>e.type==='line'&&
      [e.data.from[0],e.data.to[0]].every(x=>x>=-36&&x<=-12));
    assert.equal(left.length,4);
    const projection={owner:featureId,option:false,analytic:true,subset,box:projectionBox(outlines)};
    await run({id:'sketch.shape',payload:{...input,projection,...subset?{projectedCurves:left}:{}}});
    if(!subset)await run({id:'sketch.circle',payload:{sketchId,center:[-24,0],diameter:8}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:25}});
    await run(boss(24,18,17));
    const volume=42624+3240+5*(subset?24*20:16*Math.PI);
    await build(volume);
    const original=save();
    const plan=planHistoryMove(doc(),featureId,'down');
    assert.ok(plan.ok);
    assert.deepEqual(plan.dependentIds,[doc().features[2].id]);
    const change=(op:'up'|'down')=>commitPartEdit(app,doc(),{id:'feature.history',payload:{op,featureId}});
    if(subset){
      assert.ok(await change('down'));
      assert.deepEqual(doc().features.map(f=>f.id),plan.order);
      await app.replaceDocument(parseCadDocument(save()));
      await build(volume);
      assert.ok(await change('up'));
    }else{
      await assert.rejects(change('down'),/проекци/);
    }
    assert.equal(save(),original);
    await build(volume);
    console.log('PASS linked projection',subset?'preserved selected edges after reorder and reopen':'refused additional edges');
  }finally{app.dispose();}
}
