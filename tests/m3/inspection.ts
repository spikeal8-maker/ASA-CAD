import assert from 'node:assert/strict';
import {profileMass,revolutionMass} from '../../src/application/ProfileMass';
import {dimensionActual,inspectOverlaps,sketchDeviation,sketchJoint} from '../../src/application/SketchInspection';
import type {CadSketch} from '../../src/contracts/document';
import {fixture,near,box,source} from './reference-fixture';
import {checkInterference,inspectSurface} from '../../src/runtime/SolidInspection';
import {coordinates,patternCopies} from '../../src/web/kompas/patternCopies';
import {objectsOf} from '../../src/contracts/objects';
import {OpenCascadeMeasurementAdapter} from '../../src/runtime/OpenCascadeMeasurementAdapter';
import {KOMPAS_TOOLSETS} from '../../src/web/kompas/kompasToolsets';
import {inspectionLabels} from '../../src/web/kompas/inspectionLabels';
import registry from '../../spec/ui/command-registry.v1.json';

const {run,app,doc,build,core}=fixture();
try{
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketch['id'];
  await run({id:'sketch.rectangle',payload:{sketchId,origin:[0,0],width:40,height:20}});
  await run({id:'sketch.circle',payload:{sketchId,center:[10,5],diameter:6}});
  const sketch=doc().sketches[0];
  const p=profileMass(sketch);
  const a=9*Math.PI;
  near(p.area,800-a);near(p.perimeter,120+6*Math.PI);
  near(p.x,(16000-10*a)/(800-a));near(p.y,(8000-5*a)/(800-a));
  near(p.ix,40*20**3/12+800*(10-p.y)**2-81*Math.PI/4-a*(5-p.y)**2);
  const v=revolutionMass(p,'X',0);
  near(v.volume,2*Math.PI*(8000-5*a));
  near(v.x,(160000-50*a)/(8000-5*a));near(v.y,0);
  const vy=revolutionMass(p,'Y',40);
  near(vy.volume,2*Math.PI*(16000-30*a));near(vy.x,40);
  assert.throws(()=>revolutionMass(p,'X',7),/пересекающую/);
  const [line,next,opposite]=sketch.entities;
  assert.equal(sketchJoint(line,next)[0].angle,90);
  near(sketchDeviation(line,opposite),20);
  assert.deepEqual(inspectOverlaps(sketch),[]);
  assert.deepEqual(inspectOverlaps({...sketch,entities:[line,next,line]}),[[0,2]]);
  for(const d of doc().dimensions)near(dimensionActual(sketch,d)!,d.value);
  const half={...sketch,entities:[{...line,type:'line',data:{from:[-10,0],to:[10,0]}},
    {...next,type:'arc',data:{center:[0,0],radius:10,startAngle:0,endAngle:Math.PI}}]} as CadSketch;
  const halfMass=profileMass(half);
  near(halfMass.area,50*Math.PI);near(halfMass.y,40/(3*Math.PI));
  near(revolutionMass(halfMass,'X',0).volume,4000*Math.PI/3);
  assert.deepEqual(inspectOverlaps({...half,entities:[half.entities[1],half.entities[1]]}),[[0,1]]);

  await run({id:'sketch.finish',payload:{sketchId}});
  await run({id:'feature.extrude',payload:{sketchId,distance:11}});
  await build(p.area*11);
  const measured=await new OpenCascadeMeasurementAdapter(core).measure(doc(),{kind:'model-summary'});
  assert.equal(measured.kind,'model-summary');
  assert.ok(measured.centerOfMass);
  near(measured.centerOfMass[0],p.x);near(measured.centerOfMass[1],p.y);near(measured.centerOfMass[2],5.5);
  console.log('PASS profile moments, revolution, overlap, angle, deviation, off-axis hole and B-Rep mass centre');
}finally{app.dispose();}

const ids=new Set(Object.values(KOMPAS_TOOLSETS).flatMap(t=>t.panels.flatMap(p=>
  [...p.cols,...(p.x??[])].flat().map(x=>x.id))));
for(const id of Object.keys(inspectionLabels)){
  assert.ok(ids.has(id),id+' missing from ribbon');
  assert.equal(registry.commands.find(c=>c.id===id)?.status,'implemented',id);
}
console.log('PASS inspection ribbon and registry', Object.keys(inspectionLabels).length);

const sample=fixture();
try{
  await sample.run(source(box(10),{...box(10,10,5),id:'second'},{...box(10,10,15),id:'touch'}));
  await sample.build(12000);
  const result=checkInterference(sample.view());
  assert.equal(result.solids,3);
  assert.equal(result.pairs.length,1);
  near(result.pairs[0].volume,2000);
  near(result.pairs[0].center![0],2.5);
  const plate=box(10);
  const pipe={...plate,id:'pipe',shape:{...plate.shape,kind:'tube' as const,length:10}};
  await sample.run(source(pipe));
  await sample.build(160*Math.PI);
  const map=inspectSurface(sample.view());
  assert.ok(map.indices.length);
  near(Math.max(...map.curvature),1/3);
  near(Math.min(...map.curvature),0);
  assert.ok(map.uv.every(Number.isFinite));
  const items=objectsOf(sample.doc())!;
  const tab=coordinates('X, Y, Z\n20, 0, 0\n40,5; 0; 0');
  assert.deepEqual(tab,[[20,0,0],[40.5,0,0]]);
  assert.throws(()=>coordinates('1;;2'));
  assert.throws(()=>patternCopies(items,items[0],[...tab,...tab]));
  const next=patternCopies(items,items[0],tab);
  await sample.run({id:'feature.objects',payload:{objects:next}});
  await sample.build(480*Math.PI);
  const reopened=fixture(JSON.parse(sample.save()));
  try{
    await reopened.build(480*Math.PI);
    assert.equal(objectsOf(reopened.doc())?.at(-1)?.shape?.x,40.5);
  }finally{reopened.app.dispose();}
  assert.ok((await sample.app.undo()).ok);
  await sample.build(160*Math.PI);
  console.log('PASS interference, tangent exclusion, tube surface radii, numeric table, undo and reopen');
}finally{sample.app.dispose();}
