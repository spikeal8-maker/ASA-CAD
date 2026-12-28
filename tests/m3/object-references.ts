import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import type { V3 } from '../../src/contracts/spatial';
import { box, fixture, near, source } from './reference-fixture';

for(const bore of [false,true]){
  const {app,doc,save,run,build,pick}=fixture();
  try{
    await run(source(box()));
    await build(24000);
    if(bore){
      const support=await app.captureReference(pick([2,4,10],'face'));
      const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
      await run({id:'sketch.circle',payload:{sketchId,center:[2,4],diameter:12}});
      await run({id:'sketch.finish',payload:{sketchId}});
      await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
      await build(24000-360*Math.PI);
    }
    const feature=await app.executeReferenced([pick([0,-20,10])],references=>({
      id:'feature.fillet',payload:{references,radius:2},
    }));
    assert.ok(feature.ok,feature.error?.message);
    const volume=(w:number,h:number)=>w*(40*h-4+Math.PI)-(bore?36*Math.PI*h:0);
    await build(volume(60,10));
    const initial=save();
    const ids=doc().stableReferences.map(ref=>ref.id);
    await run(source(box(80,10,10)));
    await build(volume(80,10));
    const wide=save();
    if(!bore){
      // A stale locator nearly parallel to a real edge must not become
      // attached simply because its direction has a dot product near 1.
      const stale=JSON.parse(wide);
      stale.stableReferences[0].locator.axis=[Math.cos(.0001),Math.sin(.0001),0];
      const invalid=fixture(parseCadDocument(JSON.stringify(stale)));
      try{
        const snapshot=invalid.save();
        const refused=await invalid.app.execute(source(box(80,14,10)));
        assert.equal(refused.ok,false);
        assert.equal(invalid.save(),snapshot);
      }finally{invalid.app.dispose();}
    }
    const edge=doc().stableReferences.at(-1)!.locator;
    near(Number(edge.length),80);
    (edge.mid as V3).forEach((v,i)=>near(v,[10,-20,10][i]));
    assert.deepEqual(doc().stableReferences.map(ref=>ref.id),ids);
    if(bore){
      const circle=doc().sketches[0].entities[0];
      assert.equal(circle.type,'circle');
      assert.deepEqual(circle.data.center,[12,4]);
    }
    assert.ok((await app.undo()).ok);
    assert.equal(save(),initial);
    assert.ok((await app.redo()).ok);
    assert.equal(save(),wide);
    const second=fixture(parseCadDocument(wide));
    try{
      await second.build(volume(80,10));
      await second.run(source(box(80,14,10)));
      await second.build(volume(80,14));
      const edge=second.doc().stableReferences.at(-1)!.locator;
      (edge.mid as V3).forEach((v,i)=>near(v,[10,-20,14][i]));
      const before=second.save();
      const copy={...box(80,14,10),id:'copy'};
      // Replacing an original body with a different body at the same point,
      // or placing two bodies on the same edge, must not steal a reference.
      const almost={...copy,shape:{...copy.shape,y:1e-7}};
      for(const proposal of [source(copy),source(box(80,14,10),copy),source(box(80,14,10),almost)]){
        const rejected=await second.app.execute(proposal);
        assert.equal(rejected.ok,false);
        assert.equal(second.save(),before);
      }
      // Move the original body away, leaving an exact copy at the old
      // location. Measure individual faces, as total volume cannot tell
      // which of the two received the fillet and the cut.
      const moved=box(80,14,110);
      for(const angle of [0,90]){
        moved.shape.angle=angle;
        await second.run(source(copy,moved));
        await second.build(volume(80,14)+80*40*14);
        near(second.area([10,12,14]),3200);
        near(second.area([110,12,14]),80*38-(bore?36*Math.PI:0));
      }
    }finally{second.app.dispose();}
    console.log('PASS objects, Ø12 cut:',bore,'R2, width 60→80, undo/redo, reopen, height 10→14, ambiguous picks rejected');
  }finally{app.dispose();}
}

for(const op of ['chamfer','shell','draft','full-fillet']){
  const {app,run,build,pick,save}=fixture();
  try{
    await run(source(box()));
    await build(24000);
    const targets=op==='chamfer'?[pick([30,20,5])]:op==='draft'?[pick([30,0,5],'face')]:
      op==='shell'?[pick([0,0,10],'face')]:[pick([0,0,10],'face'),pick([30,0,5],'face'),pick([0,0,0],'face')];
    const result=await app.executeReferenced(targets.map(t=>({...t,semanticRole:op})),references=>{
      if(op==='chamfer')return {id:'feature.chamfer',payload:{distance:2,references}};
      if(op==='draft')return {id:'feature.draft',payload:{angle:3,plane:'XY',references}};
      if(op==='shell')return {id:'feature.shell',payload:{thickness:2,references}};
      return {id:'feature.fullFillet',payload:{references}};
    });
    assert.ok(result.ok,result.error?.message);
    await build();
    await run(source(box(80,10,10)));
    const expected=32000-(op==='chamfer'?20:op==='shell'?76*36*8:
      op==='draft'?2000*Math.tan(Math.PI/60):40*(50-25*Math.PI/2));
    await build(expected);
    const reopened=fixture(parseCadDocument(save()));
    try{await reopened.build(expected);}finally{reopened.app.dispose();}
    console.log('PASS rebind',op,'and reopen',expected);
  }finally{app.dispose();}
}

for(const kind of ['cylinder','tube','YZ'] as const){
  const {app,run,build,pick,doc,save}=fixture();
  const stock=async(width:number,height:number)=>{
    const b=box(width,height);
    if(kind!=='YZ')return run(source({...b,shape:{...b.shape,kind,length:width,wall:5}}));
    if(doc().features.length){
      await run({id:'part.dimension.setValue',payload:{dimensionId:doc().dimensions[0].id,value:width/2}});
      return run({id:'feature.editParameter',payload:{featureId:doc().features[0].id,values:{distance:height}}});
    }
    const sketchId=await run({id:'sketch.create',payload:{support:'YZ'}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:width}});
    const entityId=doc().sketches[0].entities[0].id;
    await run({id:'dimension.radius',payload:{sketchId,entityId,value:width/2}});
    await run({id:'sketch.finish',payload:{sketchId}});
    return run({id:'feature.extrude',payload:{sketchId,distance:height}});
  };
  const inner=kind==='tube';
  const radius=(r:number)=>inner?r-5:r;
  const volume=(r:number,h:number)=>{
    // Revolve the material removed at the outer/inner R2 corner.
    const whole=Math.PI*(r*r-(inner?(r-5)**2:0))*h;
    const sign=inner?-1:1;
    return whole-2*Math.PI*((radius(r)-sign*2)*(4-Math.PI)+sign*4/3);
  };
  try{
    await stock(24,10);
    await build();
    const r=await app.executeReferenced([pick(kind==='YZ'?[10,0,12]:[0,radius(12),10])],references=>({
      id:'feature.fillet',payload:{references,radius:2},
    }));
    assert.ok(r.ok,r.error?.message);
    await build(volume(12,10));
    await stock(40,18);
    await build(volume(20,18));
    const ref=doc().stableReferences[0].locator;
    near(Number(ref.radius),radius(20));
    near(Number(ref.length),2*Math.PI*radius(20));
    const reopened=fixture(parseCadDocument(save()));
    try{await reopened.build(volume(20,18));}finally{reopened.app.dispose();}
    console.log('PASS',kind,inner?'inner':'outer','R2, Ø24→40, height 10→18, reopen');
  }finally{app.dispose();}
}
