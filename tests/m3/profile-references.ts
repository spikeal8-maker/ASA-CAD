import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import type { V3 } from '../../src/contracts/spatial';
import { box, fixture, near, source } from './reference-fixture';

for(const parametric of [true,false]){
  const {app,save,doc,run,build,pick}=fixture();
  try{
    if(parametric)await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
    else await run(source(box()));
    await build(24000);
    const r=await app.executeReferenced([pick([30,20,5])],references=>({
      id:'feature.fillet',payload:{references,radius:2},
    }));
    assert.ok(r.ok,r.error?.message);
    await build(24000-(4-Math.PI)*10);
    const support=await app.captureReference(pick([0,0,10],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:12}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    const volume=(w:number,h:number)=>(w*40-(4-Math.PI)-36*Math.PI)*h;
    await build(volume(60,10));
    if(parametric){
      const stale=JSON.parse(save());
      stale.stableReferences[0].locator.mid[0]+=.001;
      const bad=fixture(parseCadDocument(JSON.stringify(stale)));
      try{
        const snapshot=bad.save();
        const payload={dimensionId:bad.doc().dimensions[0].id,value:80};
        assert.equal((await bad.app.execute({id:'part.dimension.setValue',payload})).ok,false);
        assert.equal(bad.save(),snapshot);
      }finally{bad.app.dispose();}
      const chamfer=await app.executeReferenced([pick([0,6,10])],references=>({
        id:'feature.chamfer',payload:{references,distance:1},
      }));
      assert.ok(chamfer.ok,chamfer.error?.message);
      // The first two references can move, but the rim of a Ø12 cut cannot
      // fit a 10 mm plate. Even a retained document must remain untouched.
      const retained=doc(),refs=retained.stableReferences,original=save();
      const rejected=await app.execute({id:'part.dimension.setValue',payload:{dimensionId:doc().dimensions[0].id,value:10}});
      assert.equal(rejected.ok,false);
      assert.match(rejected.error!.message,/привязку/);
      assert.equal(save(),original);
      assert.equal(retained.stableReferences,refs);
      assert.equal(retained.dimensions[0].value,60);
      assert.ok((await app.undo()).ok);
      await build(volume(60,10));
    }
    const ids=doc().stableReferences.map(r=>r.id);
    const sketches=structuredClone(doc().sketches);
    if(parametric)await run({id:'part.dimension.setValue',payload:{dimensionId:doc().dimensions[0].id,value:80}});
    else await run(source(box(80)));
    await build(volume(80,10));
    near(Number((doc().stableReferences[0].locator.mid as V3)[0]),40);
    const second=fixture(parseCadDocument(save()));
    try{
      await second.build(volume(80,10));
      const featureId=second.doc().features[0].id;
      if(parametric){
        await second.run({id:'feature.editParameter',payload:{featureId,values:{distance:16}}});
        await second.build(volume(80,16));
        const sketchId=second.doc().sketches[0].id;
        await second.run({id:'feature.extrude',payload:{sketchId,editId:featureId,distance:18}});
      }else await second.run(source(box(80,18)));
      await second.build(volume(80,18));
      const refs=second.doc().stableReferences;
      assert.deepEqual(refs.map(r=>r.id),ids);
      near(Number(refs[0].locator.length),18);
      near((refs[1].locator.centroid as V3)[2],18);
      assert.deepEqual(second.doc().sketches,sketches);
      console.log('PASS',parametric?'sketch':'objects','→ R2 → Ø12 → width 80 → reopen → height 18');
      const target=parametric?featureId:'source';
      for(const [axis,side,offset,w,h] of [[0,1,10,90,18],[0,-1,-4,86,18],[2,1,4,86,22]] as const){
        await second.run({id:'feature.offsetFace',payload:{target,axis,side,offset}});
        await second.build(volume(w,h));
        const [edge,support]=second.doc().stableReferences;
        near((edge.locator.mid as V3)[0],50);
        near(Number(edge.locator.length),h);
        near((support.locator.centroid as V3)[2],h);
        assert.deepEqual(second.doc().sketches.at(-1),sketches.at(-1));
      }
      const reopened=fixture(parseCadDocument(second.save()));
      try{await reopened.build(volume(86,22));}finally{reopened.app.dispose();}
      console.log('PASS direct edits of +X, −X, +Z after R2 and Ø12, profile preserved, reopen');
    }finally{second.app.dispose();}
  }finally{app.dispose();}
}

{
  const {app,save,doc,run,build,pick}=fixture();
  try{
    await run(source(box()));
    await build(24000);
    const support=await app.captureReference(pick([2,0,10],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[2,0],diameter:12}});
    const entityId=doc().sketches[0].entities[0].id;
    await run({id:'dimension.diameter',payload:{sketchId,entityId,value:12}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    await build(24000-360*Math.PI);
    const r=await app.executeReferenced([pick([2,6,10])],references=>({
      id:'feature.chamfer',payload:{references,distance:1},
    }));
    assert.ok(r.ok,r.error?.message);
    const volume=(w:number,h:number,r:number)=>w*40*h-Math.PI*(r*r*h+r+1/3);
    await build(volume(60,10,6));
    await run(source(box(80,18,10)));
    await build(volume(80,18,6));
    await run({id:'part.dimension.setValue',payload:{dimensionId:doc().dimensions[0].id,value:20}});
    await build(volume(80,18,10));
    await run({id:'feature.offsetFace',payload:{target:'source',axis:0,side:1,offset:8}});
    await build(volume(88,18,10));
    const rim=doc().stableReferences.at(-1)!.locator;
    near(Number(rim.radius),10);
    (rim.mid as V3).forEach((v,i)=>near(v,[12,0,18][i]));
    const reopened=fixture(parseCadDocument(save()));
    try{await reopened.build(volume(88,18,10));}finally{reopened.app.dispose();}
    console.log('PASS bore chamfer after translation, resizing, Ø12→20, +X and reopen');
  }finally{app.dispose();}
}

{
  const {app,save,doc,run,build,pick}=fixture();
  try{
    const stock=box();
    await run(source(stock));
    await build(24000);
    const support=await app.captureReference(pick([0,0,10],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[-4,-3],width:14,height:6}});
    const entityId=doc().sketches[0].entities[0].id;
    await run({id:'dimension.horizontal',payload:{sketchId,entityId,value:14}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    await build(24000-14*6*10);
    const dimensionId=doc().dimensions[0].id;
    const ids=doc().constraints.map(c=>c.id);
    stock.shape.angle=90;
    await run(source(stock));
    await build(24000-14*6*10);
    assert.deepEqual(doc().constraints.map(c=>c.id),ids);
    assert.equal(doc().dimensions[0].type,'vertical');
    await run({id:'part.dimension.setValue',payload:{dimensionId,value:16}});
    await build(24000-16*6*10);
    const snapshot=save();
    stock.shape.angle=135;
    assert.equal((await app.execute(source(stock))).ok,false);
    assert.equal(save(),snapshot);
    const reopened=fixture(parseCadDocument(snapshot));
    try{await reopened.build(24000-16*6*10);}finally{reopened.app.dispose();}
    console.log('PASS rectangular cut rotates with linked constraints and remains editable; oblique conflict is atomic');
  }finally{app.dispose();}
}
