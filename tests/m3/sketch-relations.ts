import assert from 'node:assert/strict';
import { parseCadDocument, PlaneGCSSketchSolverRuntime, type CadSketchId } from '../../src';
import { fixture, near } from './reference-fixture';
import { dist, dot, minus, polar, unit } from '../../src/application/SketchShapeMath';
import type { CadPoint2 as P, CadSketchLineEntity as Line } from '../../src/contracts/sketch';

const solver=new PlaneGCSSketchSolverRuntime();
await solver.init();
for (const mode of ['constraint.midpoint','constraint.collinear','constraint.polygon','sketch.autoDimensions',
  'sketch.autoDatum','sketch.autoFinish','sketch.blend'] as const){
  const {app,run,doc,save,build}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const auto=mode.startsWith('sketch.auto');
    if(auto)await run({id:'sketch.rectangle',payload:{sketchId,origin:[3,4],width:20,height:10}});
    else if(mode==='constraint.polygon')await run({id:'sketch.shape',payload:{
      sketchId,mode:'sketch.polygon',points:[[0,0],[10,0]],sides:5}});
    else {
      const second:P=mode==='sketch.blend'?[20,15]:mode==='constraint.midpoint'?[0,0]:[13,10];
      const end:P=mode==='sketch.blend'?[22,30]:mode==='constraint.midpoint'?[12,0]:[25,11];
      const line=(from:P,to:P)=>run({id:'sketch.shape',payload:{sketchId,mode:'sketch.polyline',points:[from,to]}});
      await line(mode==='constraint.midpoint'?[5,9]:[0,0],mode==='constraint.midpoint'?[5,.5]:[10,0]);
      await line(second,end);
    }
    const before=save();
    const entityIds=doc().sketches[0].entities.map(e=>e.id);
    await run({id:'sketch.change',payload:{sketchId,mode,entityIds,values:{},copy:false,anchor:[1,1],picks:[[9,0],[20,15]]}});
    const after=save();
    assert.notEqual(after,before);
    const solved=solver.solve(parseCadDocument(after),sketchId);
    assert.ok(solved.ok&&solved.converged,JSON.stringify(solved.diagnostics));
    const [x,y]=solved.entities as Line[];
    if(mode==='constraint.midpoint'){
      near(dist(y.data.from,x.data.to),dist(y.data.to,x.data.to));
      near(dist(y.data.from,x.data.to)*2,dist(y.data.from,y.data.to));
    }
    if(mode==='constraint.collinear')near(Math.abs(dot(unit(x.data.from,x.data.to),unit(x.data.from,y.data.to))),1);
    if(auto){
      assert.equal(doc().dimensions.length,mode==='sketch.autoDatum'?4:2);
      if(mode==='sketch.autoDatum')assert.ok(doc().constraints.find(c=>c.type==='fixed'));
    }
    if(mode==='sketch.blend'){
      const [m,n]=solved.entities.slice(-2);
      assert.ok(m.type==='arc'&&n.type==='arc');
      const ends=[m,n].map(({data:{center,radius,startAngle,endAngle}})=>[polar(center,radius,startAngle),polar(center,radius,endAngle)]);
      near(Math.min(...ends[0].map(p=>dist(p,x.data.to))),0);
      near(Math.min(...ends[1].map(p=>dist(p,y.data.from))),0);
      const join=ends[0].find(p=>dist(p,x.data.to)>.001)!;
      near(Math.min(...ends[1].map(p=>dist(p,join))),0);
      near(Math.abs(dot(unit(m.data.center,join),unit(n.data.center,join))),1);
      near(dot(minus(x.data.from,x.data.to),minus(m.data.center,x.data.to)),0);
    }
    await app.undo(); assert.equal(save(),before); await app.redo(); assert.equal(save(),after);
    if(auto||mode==='constraint.polygon'){
      await run({id:'feature.extrude',payload:{sketchId,distance:5}});
      await build(auto?1000:250*5*Math.sin(2*Math.PI/5));
    }
    console.log('PASS',mode);
  }finally{app.dispose();}
}
{
  const {app,run,doc,save}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    for(const points of [[[10,0],[0,10],[6,8]],[[1,11],[-10,0],[-5.6,8.8]]] as const)
      await run({id:'sketch.shape',payload:{mode:'sketch.arc3',sketchId,points}});
    const entityIds=doc().sketches[0].entities.map(e=>e.id);
    await run({id:'sketch.change',payload:{mode:'constraint.smooth',sketchId,entityIds,values:{},copy:false,
      anchor:[0,0],picks:[[0,10],[1,11]]}});
    await app.replaceDocument(parseCadDocument(save()));
    await run({id:'dimension.radius',payload:{sketchId,entityId:entityIds[0],value:13}});
    const solved=solver.solve(doc(),sketchId);
    assert.ok(solved.ok&&solved.converged);
    const [x,y]=solved.entities;
    assert.ok(x.type==='arc'&&y.type==='arc');
    near(dist(x.data.center,y.data.center),0);
    near(y.data.radius,13);
    near(dist(polar(x.data.center,13,x.data.endAngle),polar(y.data.center,13,y.data.startAngle)),0);
    console.log('PASS constraint.smooth G2 after save, reopen, change R');
  }finally{app.dispose();}
}
{
  const {app,run,doc}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const entityId=await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:10}}) as Line['id'];
    await run({id:'dimension.diameter',payload:{entityId,sketchId,value:16}});
    await run({id:'sketch.change',payload:{sketchId,mode:'sketch.move',entityIds:[entityId],
      values:{x:20,y:0},copy:true,anchor:[0,0],picks:[]}});
    const clone=doc().sketches[0].entities[1];
    assert.ok(clone.type==='circle');
    near(clone.data.diameter,16);
    console.log('PASS copy uses displayed, dimensioned geometry');
  }finally{app.dispose();}
}
solver.dispose();
