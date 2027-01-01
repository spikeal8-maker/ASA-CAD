import assert from 'node:assert/strict';
import {parseCadDocument,type CadPoint2 as P,type CadSketchId,type CadSketchEntityId} from '../../src';
import {buildPrismProfiles} from '../../src/application/SketchProfile';
import {change} from './curve-control-sample';
import {fixture,near} from './reference-fixture';
import {traces} from './analytic-profile-topology';

async function independentEllipses(){
  const t=fixture(),{doc,run,app,save}=t;
  const sketch=()=>doc().sketches[0];
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.ellipse',segments:12,
      points:[[10,10],[14,10],[10,12]]}});
    const source=sketch().curves![0],base={sketchId,copy:true,anchor:[0,0] as P,picks:[]};
    await run({id:'sketch.change',payload:{...base,mode:'sketch.patternGrid',
      entityIds:source.outputs,values:{cols:2,rows:1,dx:20,dy:0}}});
    const pattern=structuredClone(sketch().patterns![0]),entityIds=pattern.copies;
    const move={...base,mode:'sketch.move' as const,entityIds,values:{x:20,y:0}};
    const before=save();
    for(const payload of [{...move,copy:false},{...move,entityIds:entityIds.slice(1)}]){
      assert.equal((await app.execute({id:'sketch.change',payload})).ok,false);
      assert.equal(save(),before);
    }
    await run({id:'sketch.change',payload:move});
    const regions=buildPrismProfiles(sketch());
    assert.equal(regions.length,3);
    for(const p of regions){
      near(p.area,8*Math.PI);
      assert.equal(p.outer.exact?.length,1);
    }
    const moved=save();
    assert.ok((await app.undo()).ok);assert.equal(save(),before);
    assert.ok((await app.redo()).ok);assert.equal(save(),moved);
    await run({id:'sketch.change',payload:{...base,mode:'sketch.rotate',entityIds,values:{angle:90}}});
    await run({id:'sketch.change',payload:{...base,mode:'sketch.scale',entityIds:[...entityIds].reverse(),values:{scale:2}}});
    const axis=await run({id:'sketch.line',payload:{sketchId,from:[0,-10],to:[0,10]}}) as CadSketchEntityId;
    await run({id:'sketch.construction',payload:{sketchId,entityId:axis}});
    await run({id:'sketch.change',payload:{...base,mode:'sketch.mirror',entityIds:[...entityIds,axis],values:{},copy:false}});
    await run({id:'feature.extrude',payload:{sketchId,distance:3}});
    await app.replaceDocument(parseCadDocument(save()));
    const curves=sketch().curves!;
    assert.equal(curves.length,5);assert.deepEqual(sketch().patterns![0],pattern);
    for(const [i,[x,y]] of [[10,10],[50,10],[-10,30],[60,20],[-30,10]].entries()){
      const c=curves[i];
      assert.equal(c.exact,true);
      assert.equal(c.mode,source.mode);assert.equal(c.segments,source.segments);
      near(c.points[0][0],x);near(c.points[0][1],y);
      assert.ok(c.outputs.every(id=>!entityIds.includes(id)));
    }
    assert.equal(curves[4].clockwise,true);
    await t.build(216*Math.PI);
    assert.equal(traces(t.view(),18).length,12);
    assert.ok(await change(t,{points:[[50,10],[54,10],[50,13]]},1));
    await app.replaceDocument(parseCadDocument(save()));
    await t.build(228*Math.PI);
    assert.deepEqual(sketch().patterns![0],pattern);
    assert.deepEqual(sketch().curves![0],source);
  }finally{app.dispose();}
}

await independentEllipses();
console.log('PASS pattern instance transforms: independent ellipse move, rotate, scale, mirror, real OCC edges, reopen, edit and undo');
