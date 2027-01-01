import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId,type CadPoint2 as P} from '../../src';
import {curvePreview} from '../../src/application/CurveControlGeometry';
import {matchesCurve} from '../../src/application/SampledControlGeometry';
import {cross,dist,dot,unit} from '../../src/application/SketchShapeMath';
import {fixture,near,evidence} from './reference-fixture';
import {change,volume} from './curve-control-sample';

export async function closed(mode:'sketch.controlSpline'|'sketch.spline'){
  const t=fixture(),{doc,app,run,build,save}=t;
  const points:P[]=[[0,0],[10,0],[20,20],[0,25],[-20,20],[-10,0],[0,0]];
  const sketch=()=>doc().sketches[0],curve=()=>sketch().curves![0];
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{sketchId,mode,points,segments:24}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    const ids=curve().outputs,links=doc().constraints;
    const before=save();
    evidence(mode+'-closed',before);
    assert.deepEqual(curvePreview(sketch(),curve(),points).entities,sketch().entities);
    async function apply(index:number,target:P){
      const next=curve().points.slice();
      next[index]=target;
      const preview=curvePreview(sketch(),curve(),next);
      assert.ok(await change(t,{points:next}));
      assert.deepEqual(sketch().entities,preview.entities);
      await app.replaceDocument(parseCadDocument(save()));
      await build(volume(doc()));
      const c=curve(),p=c.points;
      assert.ok(matchesCurve(sketch(),c));
      assert.deepEqual(c.outputs,ids);assert.deepEqual(doc().constraints,links);
      assert.deepEqual(p[0],p[6]);assert.deepEqual(p[index],target);
      const first=sketch().entities[0],last=sketch().entities[23];
      assert.ok(first.type==='line'&&last.type==='line');
      const axis=unit(p[0],p[1]),opposite=unit(p[0],p[5]);
      near(cross(axis,opposite),0);near(dot(axis,opposite),-1);
      near(dot(axis,unit(first.data.from,first.data.to)),1);
      near(dot(axis,unit(last.data.from,last.data.to)),1);
    }
    await apply(0,[0,-5]);
    assert.deepEqual(curve().points[1],[10,-5]);
    assert.deepEqual(curve().points[5],[-10,-5]);
    await apply(1,[8,-3]);
    near(dist(curve().points[0],curve().points[5]),10);
    await apply(5,[-12,-3]);
    near(dist(curve().points[0],curve().points[1]),Math.hypot(8,2));
    const old=curve().points;
    await apply(6,[3,-6]);
    for(const i of [1,5]){
      near(curve().points[i][0],old[i][0]+3);near(curve().points[i][1],old[i][1]-1);
    }
    const saved=save(),bad=curve().points.slice();
    bad[1]=bad[0];
    await assert.rejects(change(t,{points:bad}));
    bad[1]=[8,0];bad[5]=[-8,2];
    await assert.rejects(change(t,{points:bad}));
    assert.equal(save(),saved);
  }finally{app.dispose();}
}
