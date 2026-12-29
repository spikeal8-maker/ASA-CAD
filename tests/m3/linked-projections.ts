import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {projectedCurves} from '../../src/application/ProjectedCurves';
import {projectSketch} from '../../src/application/SketchProjection';
import {projectionBox} from '../../src/application/ProjectionRefresh';
import {faceKey,branchKey,sheetPaths} from '../../src/application/SpatialRefresh';
import {facesOf,surfacePaths} from '../../src/application/SketchSurfaceCurves';
import {originPlaneFrame} from '../../src/contracts/sketchWorkplane';
import {xyz} from '../../src/contracts/construction/geometry';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {box,fixture,near,source} from './reference-fixture';

const xy=originPlaneFrame('XY');
for(const mode of ['sketch.project','sketch.section','sketch.include','sketch.spun'] as const){
  const t=fixture(),{doc,run,build,core,app,save}=t;
  try{
    await run(source(box()));
    await build(24000);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const owner=doc().features[0].id;
    const outlines=projectSketch(mode,model,xy);
    const projection={owner,mesh:model.meshes[0].meshId,subset:false,option:false,box:projectionBox(outlines)};
    await run({id:'sketch.shape',payload:{mode,sketchId,points:[],outlines,projection,construction:true}});
    const ids=doc().sketches[0].entities.map(e=>e.id);
    assert.ok(ids.length===(mode==='sketch.spun'?3:4));
    if(mode==='sketch.project'){
      const top=facesOf(model).find(f=>f.frame.normal[2]>.99)!;
      const paths=surfacePaths('sketch.isoCurve',[top],xy,undefined,.25);
      await run({id:'feature.construction',payload:{op:'create',tool:'chain',values:[paths[0].map(xyz).join('; ')],
        name:'Изолиния',link:{sketchId,mode:'sketch.isoCurve',ratio:.25,v:false,face:faceKey(model,top),
          owner,branch:branchKey(paths,paths[0]),branches:1}}});
    }
    const before=save();
    const next=fixture(parseCadDocument(before) as ReturnType<typeof doc>);
    try{
      await next.run(source(box(86,15)));
      await next.build(86*40*15);
      const sketch=next.doc().sketches[0],p=sketch.projections![0];
      near(p.box[2]-p.box[0],mode==='sketch.spun'?Math.hypot(43,15):86);
      assert.deepEqual(sketch.entities.map(e=>e.id),ids);
      if(mode==='sketch.project')assert.match(next.doc().constructions![0].values[0],/43 -10 15/);
      const edited=next.save();
      const rejected=await next.app.execute(source({...box(20),id:'unrelated'}));
      assert.ok(!rejected.ok);assert.equal(next.save(),edited);
      await next.app.undo();assert.equal(next.save(),before);
      await next.app.redo();assert.equal(next.save(),edited);
      await next.run({id:'sketch.shape',payload:{sketchId,mode,points:[],detachProjection:p.id}});
      const detached=next.doc().sketches[0].entities;
      await next.run(source(box(44,13)));
      assert.deepEqual(next.doc().sketches[0].entities,detached);
      console.log('PASS',mode,'OCC, save, reopen, resize, stable IDs, rejected source swap, undo/redo, detach');
    }finally{next.app.dispose();}
  }finally{app.dispose();}
}

{
  const {run,doc,app,save}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.line',payload:{sketchId,from:[-15,10],to:[15,10]}});
    await run({id:'feature.construction',payload:{op:'create',tool:'lofted',name:'Крыло',
      values:['-20 0 0; 0 0 6; 20 0 0','-20 10 0; 0 10 17; 20 10 0','-20 20 0; 0 20 15; 20 20 0','@uv1','0.08']}});
    const sheet=doc().constructions![0],edge=doc().sketches[0].entities[0],mode='sketch.projectSurface';
    const paths=sheetPaths(sheet,mode,xy,edge,.5,false);
    await run({id:'feature.construction',payload:{op:'create',tool:'chain',name:'Трасса',
      values:[paths[0].map(xyz).join('; ')],link:{mode,surface:sheet.id,entity:edge.id,sketchId,
        ratio:.5,v:false,branch:branchKey(paths,paths[0]),branches:1}}});
    const next=fixture(parseCadDocument(save()) as ReturnType<typeof doc>);
    try{
      const changed=structuredClone(sheet);
      changed.values[1]='-20 10 0; 0 10 22; 20 10 0';
      await next.run({id:'feature.construction',payload:{op:'edit',item:changed}});
      const curve=next.doc().constructions![1];
      assert.match(curve.values[0],/0 10 22;/);
      const saved=next.save();
      assert.equal((await next.app.execute({id:'feature.construction',payload:{op:'delete',id:sheet.id}})).ok,false);
      assert.equal(next.save(),saved);
      console.log('PASS linked projection onto a smooth loft, 17 → 22 mm, guarded surface removal');
    }finally{next.app.dispose();}
  }finally{app.dispose();}
}

// A projected edge is a reference to a particular upstream operation even
// after a second solid consumes its sketch. It must not project its own result.
{
  const {doc,run,build,core,app,save}=fixture();
  try{
    await run(source(box()));await build(24000);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const mode='sketch.project',outlines=projectSketch(mode,model,xy);
    const projection={owner:doc().features[0].id,option:false,subset:false,analytic:true,box:projectionBox(outlines)};
    await run({id:'sketch.shape',payload:{sketchId,mode,projection,outlines,construction:false,points:[]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:20}});
    await build(48000);
    const before=save();
    const cycle={...projection,owner:doc().features[1].id};
    assert.equal((await app.execute({id:'sketch.shape',payload:{
      sketchId,mode,projection:cycle,outlines,points:[],construction:true,
    }})).ok,false);
    assert.equal(save(),before);
    await run(source(box(80,12)));await build(64000);
    assert.deepEqual(doc().sketches[0].projections![0].box,[-40,-20,40,20]);
    console.log('PASS projected extrusion 48000 → 64000 mm³, rejected self-reference');
  }finally{app.dispose();}
}

{
  const {doc,run,build,core,app,save}=fixture();
  try{
    const base=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId:base,center:[0,0],diameter:40}});
    await run({id:'sketch.circle',payload:{sketchId:base,center:[0,0],diameter:12}});
    await run({id:'dimension.diameter',payload:{sketchId:base,entityId:doc().sketches[0].entities[1].id,value:12}});
    await run({id:'feature.extrude',payload:{sketchId:base,distance:12}});
    await build(12*364*Math.PI);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const mode='sketch.project',outlines=projectSketch(mode,model,xy);
    const input={sketchId,mode,points:[],outlines,construction:true} as const;
    const curves=projectedCurves(input,model,xy,-1);
    assert.equal(curves.length,2);
    const bore=curves.find(e=>e.type==='circle'&&e.data.diameter===12)!;
    assert.ok(bore);
    const projection={owner:doc().features[0].id,analytic:true,option:false,subset:true,box:projectionBox(outlines)};
    const id=await run({id:'sketch.shape',payload:{...input,projection,projectedCurves:[bore]}});
    const tube=facesOf(model).filter(f=>f.revolution);
    assert.equal(tube.length,2);
    const inner=tube.find(f=>f.side===-1)!;
    assert.ok(inner);
    const paths=surfacePaths('sketch.isoCurve',[inner],xy,undefined,.5,true);
    near(paths[0][0][2],6);
    await run({id:'feature.construction',payload:{op:'create',tool:'chain',values:[paths[0].map(xyz).join('; ')],
      name:'Внутреннее кольцо',link:{sketchId,mode:'sketch.isoCurve',ratio:.5,v:true,face:faceKey(model,inner),
        owner:projection.owner,branch:branchKey(paths,paths[0]),branches:1}}});
    const next=fixture(parseCadDocument(save()) as ReturnType<typeof doc>);
    try{
      const dim=doc().dimensions[0].id;
      await next.run({id:'part.dimension.setValue',payload:{dimensionId:dim,value:16}});
      await next.build(12*336*Math.PI);
      const ring=next.doc().constructions![0].values[0].split('; ');
      assert.equal(ring.length,97);
      for(const row of ring){
        const [x,y,z]=row.split(' ').map(Number);
        near(Math.hypot(x,y),8);near(z,6);
      }
      const [circle]=next.doc().sketches[1].entities;
      assert.ok(circle.id===id&&circle.type==='circle'&&Math.abs(circle.data.diameter-16)<1e-6);
      const before=next.save();
      const refused=await next.app.execute({id:'sketch.entity.delete',payload:{sketchId,entityId:circle.id}});
      assert.equal(refused.ok,false);assert.equal(next.save(),before);
      console.log('PASS analytic circle and 97 UV points on the bore, diameter via PlaneGCS, stable IDs after reopen');
    }finally{next.app.dispose();}
  }finally{app.dispose();}
}

{
  const {doc,run,build,core,app,save}=fixture();
  const other={...box(60,10,140),id:'unrelated'};
  try{
    await run(source(box(),other));await build(48000);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const mode='sketch.project',outlines=projectSketch(mode,model,xy);
    const input={sketchId,mode,points:[],outlines,construction:true} as const;
    const selected=projectedCurves(input,model,xy,-1).filter(e=>e.type==='line'&&e.data.from[0]<0&&e.data.to[0]<0);
    assert.equal(selected.length,1);
    const projection={owner:doc().features[0].id,analytic:true,option:false,subset:true,box:projectionBox(outlines)};
    await run({id:'sketch.shape',payload:{...input,projection,projectedCurves:selected}});
    assert.equal(doc().sketches[0].projections![0].mesh,'source');
    const before=save();
    assert.equal((await app.execute(source(other))).ok,false);
    assert.equal(save(),before);
    await run(source(other,box(70)));
    const e=doc().sketches[0].entities[0];
    assert.ok(e.type==='line'&&e.data.from[0]===-35&&e.data.to[0]===-35);
    console.log('PASS all bodies, pinned subset, rejected substitution, reorder and resize');
  }finally{app.dispose();}
}
