import assert from 'node:assert/strict';
import {parseCadDocument,type CadPartDocument,type CadSketchId,type CadPoint2 as P} from '../../src';
import {matchesCurve} from '../../src/application/SampledControlGeometry';
import {curvePreview} from '../../src/application/CurveControlGeometry';
import {curvesOf} from '../../src/application/LegacyCurveControls';
import type {CurveMode} from '../../src/contracts/sketchCurves';
import {fixture,near,evidence} from './reference-fixture';
import {curvePlate,change,volume} from './curve-control-sample';
import {route,transform} from './curve-control-route';
import {closed} from './curve-control-closed';

async function plate(mode:CurveMode){
  const initial=await curvePlate(mode);
  const t=fixture(initial);
  try{
    const before=t.save(),old=volume(initial),s=initial.sketches[0],c=s.curves![0],conic=mode==='sketch.conic';
    assert.equal(c.mode,mode);assert.ok(matchesCurve(s,c));
    const points=c.points.slice();points[2]=[0,28];
    assert.ok(await change(t,{points,...conic&&{size:.7}}));
    const after=t.save(),part=t.doc(),now=part.sketches[0],curve=now.curves![0];
    evidence(mode+'-edited',after);
    assert.deepEqual(now.entities.map(e=>e.id),s.entities.map(e=>e.id));
    assert.deepEqual(curve.outputs,c.outputs);
    assert.deepEqual(part.constraints,initial.constraints);
    assert.ok(matchesCurve(now,curve));
    assert.deepEqual(curve.points[2],[0,28]);
    if(conic)near(curve.size!,.7);
    else for(const i of [0,23]){
      const e=now.entities[i];assert.ok(e.type==='line');
      near(e.data.from[1],0);near(e.data.to[1],0);
    }
    const next=volume(part);assert.ok(next>old);
    await t.build(next);
    assert.ok((await t.app.undo()).ok);assert.equal(t.save(),before);
    await assert.rejects(change(t,{remove:true}),/участвует/);
    await assert.rejects(change(t,{points:points.slice(1)}),/координаты/);
    if(conic)await assert.rejects(change(t,{points,size:1}),/коэффициент/i);
    const payload={sketchId:s.id,entityId:c.outputs[1]};
    assert.ok(!(await t.app.execute({id:'sketch.entity.delete',payload})).ok);
    assert.ok(!(await t.app.execute({id:'sketch.entity.translate',payload:{...payload,delta:[1,2]}})).ok);
    assert.equal(t.save(),before);
    assert.ok((await t.app.redo()).ok);assert.equal(t.save(),after);
    const reopened=fixture(parseCadDocument(after));
    try{
      await reopened.build(next);
      points[2]=[0,25];
      assert.ok(await change(reopened,{points}));
      await reopened.build(volume(reopened.doc()));
    }finally{reopened.app.dispose();}
    const legacy=parseCadDocument(before) as CadPartDocument;
    delete legacy.sketches[0].curves;
    const recovered=curvesOf(legacy.sketches[0],legacy);
    assert.deepEqual(recovered.map(c=>c.mode),[mode]);
    const oldFile=fixture(legacy);
    try{
      assert.ok(await change(oldFile,{points}));
      assert.equal(oldFile.doc().sketches[0].curves?.[0].mode,mode);
      await oldFile.build(volume(oldFile.doc()));
    }finally{oldFile.app.dispose();}
    console.log(mode,old,'→',next,'mm³');
  }finally{t.app.dispose();}
}

async function joined(){
  const t=fixture(),{doc,app,run,build,save}=t;
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    for(const points of [[[-20,0],[-10,8],[-8,10],[0,10]],[[0,10],[8,10],[10,8],[20,0]]] as P[][])
      await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',points,segments:12}});
    await run({id:'sketch.line',payload:{sketchId,from:[20,0],to:[-20,0]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    assert.ok(await change(t,{points:[[-20,0],[-10,8],[-6,14],[0,10]]}));
    await app.replaceDocument(parseCadDocument(save()));
    assert.ok(await change(t,{points:[[0,10],[9,9],[10,8],[20,0]]},1));
    const s=doc().sketches[0];
    for(const c of s.curves!)assert.ok(matchesCurve(s,c));
    for(const i of [11,12]){
      const e=s.entities[i];assert.ok(e.type==='line');near(e.data.from[1],10);near(e.data.to[1],10);
    }
    await build(volume(doc()));
    const before=save(),ids=s.entities.map(e=>e.id);
    evidence('joined',before);
    const move:P[]=[[-20,0],[-10,8],[-6,10],[1,14]];
    const preview=curvePreview(s,s.curves![0],move);
    assert.equal(preview.adjacent.size,1);
    assert.ok(await change(t,{points:move}));
    assert.deepEqual(doc().sketches[0].entities,preview.entities);
    await build(volume(doc()));
    const after=save();
    assert.ok((await app.undo()).ok);assert.equal(save(),before);
    assert.ok((await app.redo()).ok);assert.equal(save(),after);
    await app.replaceDocument(parseCadDocument(after));
    const [left,right]=doc().sketches[0].curves!;
    assert.deepEqual(left.points.slice(-2),[[-5,14],[1,14]]);
    assert.deepEqual(right.points.slice(0,2),[[1,14],[10,14]]);
    assert.ok(await change(t,{points:[[-2,11],...right.points.slice(1)]},1));
    await app.replaceDocument(parseCadDocument(save()));
    await build(volume(doc()));
    const next=doc().sketches[0];
    assert.deepEqual(next.entities.map(e=>e.id),ids);
    assert.deepEqual(next.curves![0].points.slice(-2),[[-8,11],[-2,11]]);
    assert.deepEqual(next.curves![1].points.slice(0,2),[[-2,11],[7,11]]);
    for(const i of [11,12]){
      const e=next.entities[i];assert.ok(e.type==='line');near(e.data.from[1],11);near(e.data.to[1],11);
    }
    const line=next.entities[12];assert.ok(line.type==='line');
    await run({id:'constraint.fixed',payload:{sketchId,entityId:line.id,frozenGeometry:{
      type:'line',from:line.data.from,to:line.data.to,
    }}});
    const fixed=save();
    await assert.rejects(change(t,{points:move}),/зафиксирован/);assert.equal(save(),fixed);
    const branch={...next,entities:[...next.entities,{...line,data:{from:line.data.from,to:[0,24] as P}}]};
    assert.throws(()=>curvePreview(branch,next.curves![0],move),/стык/);
  }finally{app.dispose();}
}

async function reversed(){
  const t=fixture(),{doc,app,run,build}=t;
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{mode:'sketch.spline',sketchId,segments:12,points:[[-20,0],[-8,10],[0,10]]}});
    await run({id:'sketch.shape',payload:{mode:'sketch.controlSpline',sketchId,segments:12,points:[[20,0],[8,10],[0,10]]}});
    await run({id:'sketch.line',payload:{sketchId,from:[20,0],to:[-20,0]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    assert.ok(await change(t,{points:[[-20,0],[-8,10],[2,11]]}));
    await build();
    const s=doc().sketches[0];
    assert.deepEqual(s.curves![1].points.slice(1),[[10,11],[2,11]]);
    for(const i of [11,23]){
      const e=s.entities[i];assert.ok(e.type==='line');near(e.data.from[1],11);near(e.data.to[1],11);
    }
  }finally{app.dispose();}
}

for(const mode of ['sketch.controlSpline','sketch.spline','sketch.conic'] as const)await plate(mode);
await transform();
await route();
await joined();
await reversed();
await closed('sketch.controlSpline');
await closed('sketch.spline');
console.log('PASS curve controls: OCC, tangent shoulders, undo, reopen, legacy recognition, conversion, copy, deletion, route, joined and closed G1');
