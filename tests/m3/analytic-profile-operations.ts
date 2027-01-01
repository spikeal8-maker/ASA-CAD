import assert from 'node:assert/strict';
import {parseCadDocument,type CadPoint2 as P,type CadSketchId,type CadSketchEntityId} from '../../src';
import {fixture,near,evidence,box,source} from './reference-fixture';
import {traces,throughStep} from './analytic-profile-topology';
import {change} from './curve-control-sample';

export async function patternedEllipse(){
  const t=fixture(),{doc,run,app,save}=t;
  const sketch=()=>doc().sketches[0];
  const points:P[]=[[10,20],[13,24],[6.8,22.4]];
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'YZ'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.ellipse',points,segments:13}});
    const source=sketch().curves![0];
    assert.deepEqual(source.points,points);
    const pattern={sketchId,mode:'sketch.patternCircle' as const,entityIds:[...source.outputs].reverse(),
      anchor:[0,0] as P,copy:true,picks:[],values:{count:2,angle:360}};
    const original=save();
    assert.equal((await app.execute({id:'sketch.change',payload:{...pattern,entityIds:source.outputs.slice(0,6)}})).ok,false);
    assert.equal(save(),original);
    await run({id:'sketch.change',payload:pattern});
    const patternId=sketch().patterns![0].id,copy=[...sketch().patterns![0].copies];
    await run({id:'feature.extrude',payload:{sketchId,distance:5}});
    const before=2*5*4*Math.PI*5;
    await t.build(before);
    const check=(v:ReturnType<typeof t.view>)=>{
      const list=traces(v,6);
      assert.equal(list.length,4);
      for(const q of list){
        assert.deepEqual(q.mult,q.periodic?[2,2,2,2,2]:[3,2,2,2,3]);near(q.weights[1],Math.SQRT1_2);
        near(Math.abs(q.at[0][1]),13);near(Math.abs(q.at[0][2]),24);
        near(q.ends[0][1],q.ends[1][1]);near(q.ends[0][2],q.ends[1][2]);
      }
    };
    check(t.view());
    throughStep(t.view(),before,'ellipse',check);
    const stretched:P[]=[points[0],points[1],[5.2,23.6]];
    assert.ok(await change(t,{points:stretched}));
    await app.replaceDocument(parseCadDocument(save()));
    await t.build(300*Math.PI);
    await run({id:'sketch.change',payload:{...pattern,patternId,patternAction:'detach'}});
    await app.replaceDocument(parseCadDocument(save()));
    await t.build(300*Math.PI);
    assert.deepEqual(sketch().curves![1].outputs,copy.reverse());
    assert.ok(await change(t,{points}));
    await t.build(250*Math.PI);
    evidence('exact-ellipse',save());
    const safe=save();
    await assert.rejects(change(t,{points:[points[0],points[1],points[1]]}));
    assert.equal(save(),safe);
  }finally{app.dispose();}
}

export async function joined(){
  const t=fixture(),{doc,run,app,save}=t;
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const points:P[]=[[-10,0],[-5,8],[0,8]];
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.spline',points,segments:12}});
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',points:[[0,8],[5,8],[10,0]],segments:12}});
    await run({id:'sketch.line',payload:{sketchId,from:[10,0],to:[-10,0]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:7}});
    assert.ok(await change(t,{points:[[-10,0],[-5,8],[-1,10]]}));
    await app.replaceDocument(parseCadDocument(save()));await t.build();
    const curves=traces(t.view(),9);
    assert.equal(curves.length,4);
    for(const c of curves){
      const end=c.degree===3?1:0;
      const p=c.at[end?4:0],d=c.ends[end];
      near(p[0],-1);near(p[1],10);
      near(d[1],0);assert.ok(d[0]>0);
    }
    const before=save();
    const drift=parseCadDocument(before) as ReturnType<typeof doc>;
    const c=drift.sketches[0].curves![0];
    c.points=[c.points[0],[123,4],c.points[2]];
    const bad=fixture(drift);
    try{
      const result=await bad.app.execute({id:'document.rebuild',payload:{}});
      assert.equal(result.ok,false);assert.equal(bad.core.getLastAnalysis(),null);
    }finally{bad.app.dispose();}
    assert.equal(save(),before);
  }finally{app.dispose();}
}

// By Pappus' theorem the parabola's centroid 2 mm above the chord
// traverses a circle of radius 12 mm when the chord is shifted to Y=10.
export async function revolved(){
  const t=fixture(),{run,app,save}=t;
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',points:[[0,10],[5,20],[10,10]]}});
    await run({id:'sketch.line',payload:{sketchId,from:[10,10],to:[0,10]}});
    await run({id:'feature.revolve',payload:{sketchId,angle:360,axis:'horizontal'}});
    await t.build(800*Math.PI);
    await app.replaceDocument(parseCadDocument(save()));
    await t.build(800*Math.PI);
  }finally{app.dispose();}
}

export async function mirroredCut(){
  const t=fixture(),{doc,run,app,save}=t;
  try{
    await run(source(box(60,8)));
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.ellipse',points:[[10,0],[16,0],[10,4]],segments:15}});
    const axis=await run({id:'sketch.line',payload:{sketchId,from:[0,-15],to:[0,15]}}) as CadSketchEntityId;
    await run({id:'sketch.construction',payload:{sketchId,entityId:axis}});
    const ids=doc().sketches[0].curves![0].outputs;
    await run({id:'sketch.change',payload:{sketchId,mode:'sketch.mirror',entityIds:[...ids,axis],
      anchor:[0,0],copy:true,picks:[],values:{}}});
    assert.equal(doc().sketches[0].curves![1].clockwise,true);
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    await app.replaceDocument(parseCadDocument(save()));
    await t.build(8*(60*40-48*Math.PI));
    assert.ok(await change(t,{points:[[-10,0],[-16,0],[-10,5]]},1));
    await t.build(8*(60*40-54*Math.PI));
  }finally{app.dispose();}
}
