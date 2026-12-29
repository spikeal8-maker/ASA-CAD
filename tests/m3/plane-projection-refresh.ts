import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId,type CadStableReferenceId} from '../../src';
import {construct} from '../../src/contracts/construction';
import {projectSketch} from '../../src/application/SketchProjection';
import {projectionBox} from '../../src/application/ProjectionRefresh';
import {branchKey,linkFrame,sheetPaths} from '../../src/application/SpatialRefresh';
import {xyz} from '../../src/contracts/construction/geometry';
import {planeFramePoint} from '../../src/contracts/sketchWorkplane';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {box,fixture,source} from './reference-fixture';

// A saved locator is a snapshot. Older documents may already have the
// target locator even though the editable plane still has different values.
for(const driver of [false,true]){
  const {doc,run,build,core,app,save}=fixture();
  const values=['0 0 0','1 0 0','0 1 0'];
  const volume=driver?12*8*5:24000;
  try{
    if(!driver)await run(source(box()));
    const id=await run({id:'feature.construction',payload:{op:'create',tool:'frame',
      values,name:'Опора'}}) as CadStableReferenceId;
    const frameSketch=await run({id:'feature.construction',payload:{op:'sketch',id}}) as CadSketchId;
    if(driver){
      await run({id:'sketch.rectangle',payload:{sketchId:frameSketch,origin:[0,0],width:12,height:8}});
      await run({id:'sketch.finish',payload:{sketchId:frameSketch}});
      await run({id:'feature.extrude',payload:{sketchId:frameSketch,distance:5}});
    }
    await build(volume);
    const sketchId=driver?await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId:frameSketch;
    const sketch=()=>doc().sketches.find(s=>s.id===sketchId)!;
    const ids=()=>sketch().entities.map(e=>e.id);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const mode='sketch.project';
    const outlines=projectSketch(mode,model,linkFrame(doc(),sketch(),model));
    const projection={owner:doc().features[0].id,option:false,subset:false,analytic:true,box:projectionBox(outlines)};
    await run({id:'sketch.shape',payload:{sketchId,mode,projection,outlines,construction:true,points:[]}});
    const oldIds=ids();
    assert.equal(oldIds.length,4);
    // Both endpoints of each ID matter for constraints tied to a/b.
    const world=()=>{
      const frame=linkFrame(doc(),sketch());
      return Object.fromEntries(sketch().entities.map(e=>{
        assert.ok(e.type==='line');
        return [e.id,[e.data.from,e.data.to].map(q=>xyz(planeFramePoint(frame,q)))];
      }));
    };
    const anchors=driver?undefined:world();
    const check=async(next:string[],expected:number[])=>{
      const loaded=parseCadDocument(save());
      assert.ok(loaded.kind==='part');
      const f=construct('frame',next).plane!;
      const ref=loaded.stableReferences.find(r=>r.id===id)!;
      ref.locator={kind:'construction',centroid:f.origin,axis:f.normal,pos:f.u};
      await app.replaceDocument(parseCadDocument(loaded));
      const before=save();
      const item={...doc().constructions![0],values:next};
      await run({id:'feature.construction',payload:{op:'edit',item}});
      assert.deepEqual(doc().stableReferences.find(r=>r.id===id),ref);
      assert.deepEqual(sketch().projections![0].box,expected);
      assert.deepEqual(ids(),oldIds);
      if(!driver)assert.deepEqual(world(),anchors);
      const after=save();
      assert.ok((await app.undo()).ok);assert.equal(save(),before);
      assert.ok((await app.redo()).ok);assert.equal(save(),after);
      await app.replaceDocument(parseCadDocument(after));await build(volume);
      assert.deepEqual(sketch().projections![0].box,expected);
      assert.deepEqual(ids(),oldIds);
      if(!driver)assert.deepEqual(world(),anchors);
    };
    await check(['7 2 0','1 0 0','0 1 0'],driver?[7,2,19,10]:[-37,-22,23,18]);
    await check(['7 2 0','0 1 0','-1 0 0'],driver?[-1,2,7,14]:[-22,-23,18,37]);
    console.log('PASS',driver?'extrusion plane':'projection plane','move, rotate, unchanged locator, IDs, undo, redo, reopen');
  }finally{app.dispose();}
}

{
  const {doc,run,app,save}=fixture();
  try{
    const id=await run({id:'feature.construction',payload:{op:'create',tool:'frame',
      values:['0 0 0','1 0 0','0 1 0'],name:'Опора кривой'}}) as CadStableReferenceId;
    const sketchId=await run({id:'feature.construction',payload:{op:'sketch',id}}) as CadSketchId;
    await run({id:'sketch.line',payload:{sketchId,from:[-15,5],to:[15,5]}});
    await run({id:'feature.construction',payload:{op:'create',tool:'lofted',name:'Крыло',
      values:['-20 0 0; 0 0 6; 20 0 0','-20 10 0; 0 10 17; 20 10 0','-20 20 0; 0 20 15; 20 20 0','@uv1','0.08']}});
    const sheet=doc().constructions![1],s=doc().sketches[0],edge=s.entities[0],mode='sketch.projectSurface';
    const paths=sheetPaths(sheet,mode,linkFrame(doc(),s),edge,.5,false);
    await run({id:'feature.construction',payload:{op:'create',tool:'chain',name:'Трасса',
      values:[paths[0].map(xyz).join('; ')],link:{mode,surface:sheet.id,entity:edge.id,sketchId,
        ratio:.5,v:false,branch:branchKey(paths,paths[0]),branches:1}}});
    const loaded=parseCadDocument(save());
    assert.ok(loaded.kind==='part');
    const ref=loaded.stableReferences.find(r=>r.id===id)!;
    ref.locator={kind:'construction',centroid:[0,5,0],axis:[0,0,1],pos:[1,0,0]};
    await app.replaceDocument(parseCadDocument(loaded));
    const item={...doc().constructions![0],values:['0 5 0','1 0 0','0 1 0']};
    await run({id:'feature.construction',payload:{op:'edit',item}});
    assert.deepEqual(doc().stableReferences.find(r=>r.id===id),ref);
    assert.match(doc().constructions![2].values[0],/0 10 17;/);
    console.log('PASS spatial curve follows its sketch plane on a lofted surface');
  }finally{app.dispose();}
}
