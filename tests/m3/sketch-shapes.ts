import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import { fixture, near } from './reference-fixture';
import type { ShapeInput,SketchShape } from '../../src/contracts/sketchShapes';

const pi=Math.PI;
const profiles:Array<[SketchShape,ShapeInput['points'],number,number?]>=[
  ['sketch.rectangleCenter',[[0,0],[30,20]],2400],
  ['sketch.rectangle3',[[3,4],[33,44],[29,47]],250],
  ['sketch.circle2',[[-5,0],[5,0]],25*pi],
  ['sketch.circle3',[[0,5],[5,0],[0,-5]],25*pi],
  ['sketch.polygon',[[0,0],[10,0]],150*Math.sqrt(3)],
  ['sketch.polygonOutside',[[0,0],[10,0]],400],
  ['sketch.polygonEdge',[[5,5],[15,5],[8,0]],100],
  ['sketch.slot',[[0,0],[20,0],[8,3]],120+9*pi],
  ['sketch.slotCenter',[[0,0],[10,0],[8,3]],120+9*pi],
  ['sketch.slotOverall',[[0,0],[26,0],[20,2]],120+9*pi,6],
  ['sketch.arcSlot3',[[10,0],[-10,0],[0,-10],[0,-12]],44*pi],
  ['sketch.arcSlotCenter',[[0,0],[10,0],[0,10],[0,8]],24*pi],
  ['sketch.polyline',[[0,0],[8,0],[8,5],[0,0]],20],
  ['sketch.ellipse',[[0,0],[10,0],[0,5]],24*50*Math.sin(pi/24)],
];

for (const [mode,points,area,size] of profiles) {
  const part=fixture(),{app,run,doc,save,build}=part;
  try {
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const sides=mode==='sketch.polygon'?6:4;
    await run({id:'sketch.shape',payload:{mode,sketchId,points,size,sides}});
    const entities=structuredClone(doc().sketches[0].entities);
    assert.ok(entities.length);
    assert.ok((await app.undo()).ok);
    assert.equal(doc().sketches[0].entities.length,0);
    assert.ok((await app.redo()).ok);
    assert.deepEqual(doc().sketches[0].entities,entities);
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:5}});
    await build(area*5);
    await app.replaceDocument(parseCadDocument(save()));
    assert.deepEqual(doc().sketches[0].entities,entities);
    await run({id:'feature.editParameter',payload:{featureId:doc().features[0].id,values:{distance:8}}});
    await build(area*8);
    console.log('PASS',mode,'undo, redo, volume, reopen, edit extrusion');
  } finally {app.dispose();}
}

const {app,doc,run,save}=fixture();
try {
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  const shape=(input:Omit<ShapeInput,'sketchId'>)=>run({id:'sketch.shape',payload:{...input,sketchId}});
  for(const [mode,points] of [
    ['sketch.circle3',[[0,0],[1,1],[2,2]]],
    ['sketch.slotOverall',[[0,0],[2,0],[2,2]]],
    ['sketch.rectangle3',[[0,0],[0,0],[1,1]]],
    ['sketch.arcSlotCenter',[[0,0],[10,0],[0,10],[0,25]]],
  ] as const){
    const before=save();
    assert.equal((await app.execute({id:'sketch.shape',payload:{mode,points,sketchId}})).ok,false);
    assert.equal(save(),before);
  }
  await shape({mode:'sketch.midpointLine',points:[[5,0],[10,0]]});
  assert.deepEqual(doc().sketches[0].entities[0].data,{from:[0,0],to:[10,0]});
  await shape({mode:'sketch.polyline',points:[[0,0],[0,10],[10,0]]});
  const lines=doc().sketches[0].entities.map(e=>e.id);
  await shape({mode:'sketch.circleTan2',points:[[2,0],[0,2]],size:2,lines:lines.slice(0,2)});
  assert.deepEqual(doc().sketches[0].entities.at(-1)?.data,{center:[2,2],diameter:4});
  await shape({mode:'sketch.circleTan3',points:[[3,0],[0,3],[5,5]],lines});
  assert.equal(doc().constraints.filter(c=>c.type==='tangent').length,5);
  const c=doc().sketches[0].entities.at(-1);
  assert.ok(c?.type==='circle'); near(c.data.diameter,20-10*Math.sqrt(2));
  await shape({mode:'sketch.arcTangent',points:[[10,0],[12,2]],lines:[lines[0]]});
  const arc=doc().sketches[0].entities.at(-1);
  assert.ok(arc?.type==='arc'); assert.deepEqual(arc.data.center,[10,2]);
  await shape({mode:'sketch.arc3',points:[[1,0],[0,1],[-1,0]]});
  const major=doc().sketches[0].entities.at(-1);
  assert.ok(major?.type==='arc'); near(major.data.endAngle-major.data.startAngle,pi*1.5);
  assert.deepEqual(parseCadDocument(save()),JSON.parse(save()));
  console.log('PASS invalid geometry, line, tangent circles, tangent arc and major three-point arc');
} finally {app.dispose();}

for(const mode of ['sketch.spline','sketch.controlSpline','sketch.conic'] as const) {
  const {app,run,doc,save}=fixture();
  try {
    const sketchId=await run({id:'sketch.create',payload:{support:'YZ'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{mode,sketchId,points:[[0,0],[10,0],[0,10]],segments:24}});
    const vertices=doc().sketches[0].entities;
    assert.equal(vertices.length,24);
    const halfway=vertices[11];
    assert.ok(halfway.type==='line');
    assert.deepEqual(halfway.data.to,mode==='sketch.spline'?[10,0]:mode==='sketch.conic'?[2.5,5]:[5,2.5]);
    await app.replaceDocument(parseCadDocument(save()));
    assert.deepEqual(doc().sketches[0].entities,vertices);
    console.log('PASS',mode,'24 connected segments and reopen');
  } finally {app.dispose();}
}
