import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId,type CadPoint2 as P} from '../../src';
import {matchesCurve} from '../../src/application/SampledControlGeometry';
import {change} from './curve-control-sample';
import {objectsOf,type Collection} from '../../src/contracts/objects';
import {routeChoices} from '../../src/web/pathModel';
import {patternOnPath} from '../../src/web/fusion/SelectionPath';
import {fixture,near,box,source} from './reference-fixture';
export async function transform(){
  const {run,app,doc,save}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const points:P[]=[[0,0],[4,6],[12,0]];
    await run({id:'sketch.shape',payload:{mode:'sketch.polyline',sketchId,points}});
    const entities=doc().sketches[0].entities;
    const cmd={sketchId,entityIds:entities.map(e=>e.id),copy:false,picks:[],anchor:points[0]};
    await run({id:'sketch.change',payload:{...cmd,mode:'sketch.toSpline',values:{segments:24}}});
    const c=doc().sketches[0].curves![0];
    assert.deepEqual(c.points,points);
    await run({id:'sketch.change',payload:{...cmd,entityIds:c.outputs,mode:'sketch.move',copy:true,values:{x:12,y:9}}});
    const copy=doc().sketches[0].curves![1];
    assert.ok(matchesCurve(doc().sketches[0],copy));near(copy.points[0][0],12);near(copy.points[0][1],9);
    const t=fixture(parseCadDocument(save()));
    try{
      assert.ok(await change(t,{remove:true},1));
      assert.equal(t.doc().sketches[0].curves?.length,1);
      assert.ok(await change(t,{remove:true}));
      assert.equal(t.doc().sketches[0].entities.length,0);
      assert.equal(t.doc().constraints.length,0);
    }finally{t.app.dispose();}
  }finally{app.dispose();}
}

export async function route(){
  const t=fixture(),{doc,app,run,build,save}=t;
  const group=()=>(objectsOf(doc())![0] as Collection);
  try{
    const seed=box(3,3);seed.shape.length=3;
    await run(source(seed));
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const points:P[]=[[0,0],[20,12],[40,0]];
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',points,segments:24}});
    const items=objectsOf(doc())!,[first,...tail]=routeChoices(doc());
    const pattern=patternOnPath(items,{...first,meshId:'',segment:-1},3,false,true,items,doc(),tail.map(p=>p.piece));
    await run({id:'feature.objects',payload:{objects:[pattern]}});
    const ids=group().children.map(e=>e.id);
    await build(81);near(group().children[1].shape!.y,6);
    await app.replaceDocument(parseCadDocument(save()));
    assert.ok(await change(t,{points:[[0,0],[20,24],[40,0]]}));
    await build(81);near(group().children[1].shape!.y,12);
    await app.replaceDocument(parseCadDocument(save()));
    await build(81);near(group().children[1].shape!.y,12);
    assert.deepEqual(group().children.map(e=>e.id),ids);
    const before=save();
    await assert.rejects(change(t,{remove:true}));assert.equal(save(),before);
  }finally{app.dispose();}
}
