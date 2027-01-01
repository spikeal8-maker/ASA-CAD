import assert from 'node:assert/strict';
import {parseCadDocument,type CadPoint2 as P,type CadSketchId} from '../../src';
import {fixture,near} from './reference-fixture';

type Test=ReturnType<typeof fixture>;
type Change=(t:Test,index:number,radius:number,center?:P)=>Promise<boolean>;
async function sample(draw:(t:Test,id:CadSketchId)=>Promise<void>){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await draw(t,sketchId);
  }finally{t.app.dispose();}
}

export async function cases(change:Change){
  for(const angle of [0,.83]){
    await sample(async(t,sketchId)=>{
      const {run,build,doc,save}=t;
      const p=(x:number,y:number):P=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)];
      const slot=(r:number)=>6*(40*r+Math.PI*r*r);
      // Reversed top rail and non-contiguous order.
      await run({id:'sketch.arc',payload:{sketchId,center:p(-10,0),start:p(-10,5),end:p(-10,-5)}});
      await run({id:'sketch.arc',payload:{sketchId,center:p(10,0),start:p(10,-5),end:p(10,5)}});
      await run({id:'sketch.line',payload:{sketchId,from:p(-10,5),to:p(10,5)}});
      await run({id:'sketch.line',payload:{sketchId,from:p(-10,-5),to:p(10,-5)}});
      await run({id:'feature.extrude',payload:{sketchId,distance:6}});
      await build(slot(5));
      assert.ok(await change(t,0,7));
      await build(slot(7));
      const [,right,rail]=doc().sketches[0].entities;
      assert.ok(right.type==='arc'&&rail.type==='line');near(right.data.radius,7);
      near(rail.data.from[0],p(-10,7)[0]);near(rail.data.from[1],p(-10,7)[1]);
      near(right.data.center[0],p(10,0)[0]);near(right.data.center[1],p(10,0)[1]);
      const loaded=fixture(parseCadDocument(save()));
      try{
        await loaded.build(slot(7));
        await loaded.run({id:'dimension.radius',payload:{sketchId,entityId:right.id,value:7}});
        const before=loaded.save();
        await assert.rejects(change(loaded,0,9),/Размер соседнего/);
        assert.equal(loaded.save(),before);
        await loaded.build(slot(7));
      }finally{loaded.app.dispose();}
      await run({id:'constraint.fixed',payload:{sketchId,entityId:rail.id,frozenGeometry:{type:'line',...rail.data}}});
      const before=save();
      await assert.rejects(change(t,0,6),/зафиксирован/);assert.equal(save(),before);
      await build(slot(7));
    });
  }
  await sample(async(t,sketchId)=>{
    // Two independent directions. The vertical rail stays tangent and
    // the oblique closing edge keeps its inclination on both edits.
    const wedge=(r:number)=>3*r*r*(Math.PI+1);
    await t.run({id:'sketch.arc',payload:{sketchId,center:[0,0],start:[10,0],end:[-10,0]}});
    await t.run({id:'sketch.line',payload:{sketchId,from:[-10,0],to:[-10,-5],orientation:'vertical'}});
    await t.run({id:'sketch.line',payload:{sketchId,from:[10,0],to:[-10,-5]}});
    await t.run({id:'feature.extrude',payload:{sketchId,distance:6}});
    await t.build(wedge(10));
    for(const r of [12,8]){
      assert.ok(await change(t,0,r));
      await t.build(wedge(r));
      const rail=t.doc().sketches[0].entities[1];
      assert.ok(rail.type==='line');near(rail.data.to[0],-r);near(rail.data.to[1],-r/2);
    }
  });
  await sample(async(t,sketchId)=>{
    const segment=(r:number,half:number)=>r*r*Math.asin(half/r)-half*Math.sqrt(r*r-half*half);
    const lens=(r:number)=>6*(segment(r,.6*r)+segment(5,.6*r));
    await t.run({id:'sketch.arc',payload:{sketchId,center:[0,-4],start:[3,0],end:[-3,0]}});
    await t.run({id:'sketch.arc',payload:{sketchId,center:[0,4],start:[-3,0],end:[3,0]}});
    await t.run({id:'feature.extrude',payload:{sketchId,distance:6}});
    await t.build(lens(5));
    assert.ok(await change(t,0,4,[1,-4]));
    await t.build(lens(4));
    const before=t.save();
    await assert.rejects(change(t,0,9),/Хорда/);assert.equal(t.save(),before);
    const loaded=fixture(parseCadDocument(before));
    try{await loaded.build(lens(4));}finally{loaded.app.dispose();}
  });
  await sample(async(t,sketchId)=>{
    for(const [start,end] of [[[6,0],[-6,0]],[[-6,0],[0,-6]],[[0,-6],[6,0]]] as const)
      await t.run({id:'sketch.arc',payload:{sketchId,center:[0,0],start,end}});
    await t.run({id:'feature.extrude',payload:{sketchId,distance:4}});
    await t.build(144*Math.PI);
    assert.ok(await change(t,0,9,[1,2]));
    await t.build(324*Math.PI);
  });
  await sample(async(t,sketchId)=>{
    // Open S-chain, external tangency at the two end points of opposite arcs.
    await t.run({id:'sketch.arc',payload:{sketchId,center:[0,0],start:[5,0],end:[-5,0]}});
    await t.run({id:'sketch.arc',payload:{sketchId,center:[-10,0],start:[-15,0],end:[-5,0]}});
    await t.run({id:'sketch.line',payload:{sketchId,from:[-15,0],to:[-15,6],orientation:'vertical'}});
    await t.run({id:'sketch.arc',payload:{sketchId,center:[-18,6],start:[-15,6],end:[-21,6]}});
    assert.ok(await change(t,0,7,[2,3]));
    const [,b,line,d]=t.doc().sketches[0].entities;
    assert.ok(b.type==='arc'&&line.type==='line'&&d.type==='arc');
    near(b.data.center[0],-10);near(b.data.center[1],3);
    near(line.data.to[0],-15);near(line.data.to[1],9);
    near(d.data.center[0],-18);near(d.data.center[1],9);
  });
  console.log('PASS slots, rotated rails, fixed/dimensioned donors, lens branch, split circle and external S-chain');
}
