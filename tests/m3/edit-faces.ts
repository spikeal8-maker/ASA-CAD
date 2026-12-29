import assert from 'node:assert/strict';
import {fixture,box,source,near} from './reference-fixture';
import type {V3} from '../../src/contracts/spatial';
import type {CadSketchId} from '../../src/contracts/ids';
import {parseCadDocument} from '../../src';

const projects=[];
for(const operation of ['remove','replace'] as const){
  const {run,app,save,build,pick,doc}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[-30,-20],width:60,height:40}});
    if(operation==='remove')await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:10}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    await build(operation==='remove'?24000-250*Math.PI:24000);
    if(operation==='replace'){
      const id=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
      await run({id:'sketch.rectangle',payload:{sketchId:id,origin:[-10,-10],width:20,height:20}});
      await run({id:'sketch.finish',payload:{sketchId:id}});
      await run({id:'feature.extrude',payload:{sketchId:id,distance:20}});
      await build(28000);
    }
    const before=save();
    const points:V3[]=operation==='remove'?[[0,-5,5]]:[[0,0,20],[-20,0,10]];
    const request=(p:V3)=>({...pick(p,'face'),semanticRole:'direct-'+operation});
    const result=await app.executeReferenced(points.map(request),references=>({
      id:'feature.editFaces',payload:{references,operation},
    }));
    assert.ok(result.ok,result.error?.message);
    await build(24000);
    assert.equal(doc().features.at(-1)?.type,'edit-faces');
    const saved=save();
    const replay=fixture(parseCadDocument(saved));
    try{await replay.build(24000);}finally{replay.app.dispose();}
    assert.ok((await app.undo()).ok);
    await build(operation==='remove'?24000-250*Math.PI:28000);
    assert.equal(doc().features.length,JSON.parse(before).features.length);
    assert.ok((await app.redo()).ok);
    await build(24000);
    projects.push(JSON.parse(before));
    console.log('PASS',operation,'B-Rep, replay, undo/redo');
  }finally{app.dispose();}
}
export const examples=projects;

const draft=fixture();
try{
  await draft.run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  await draft.build(24000);
  const face={...draft.pick([30,0,5],'face'),semanticRole:'draft-side'};
  const edge={...draft.pick([30,0,0]),semanticRole:'draft-fixed'};
  const angle=5;
  const result=await draft.app.executeReferenced([face,edge],references=>({
    id:'feature.draft',payload:{plane:'edge',angle,references},
  }));
  assert.ok(result.ok,result.error?.message);
  await draft.build();
  const volume=draft.app.getModelVolume()!;
  assert.ok(Math.abs(Math.abs(volume-24000)-2000*Math.tan(angle*Math.PI/180))<1e-5);
  const replay=fixture(parseCadDocument(draft.save()));
  try{await replay.build(volume);}finally{replay.app.dispose();}
  console.log('PASS edge-defined draft, analytic volume and replay');
}finally{draft.app.dispose();}

for(const kind of ['box','cylinder','sphere'] as const){
  const {run,app,save,build,pick,area}=fixture();
  try{
    const seed=box(40,40);
    await run(source({...seed,shape:{...seed.shape,kind}}));
    const volume=kind==='box'?64000:kind==='sphere'?32000*Math.PI/3:16000*Math.PI;
    await build(volume);
    const operation=kind==='box'?'split':'silhouette';
    const location:V3=kind==='box'?[6,5,40]:[0,20,20];
    const selected={...pick(location,'face'),semanticRole:'direct-'+operation};
    const result=await app.executeReferenced([selected],references=>({
      id:'feature.editFaces',payload:{operation,references,axis:0,offset:kind==='box'?5:0},
    }));
    assert.ok(result.ok,result.error?.message);
    await build(volume);
    if(kind==='box'){
      near(area([12,0,40]),600);
      near(area([-12,0,40]),1000);
    }
    const replay=fixture(parseCadDocument(save()));
    try{
      await replay.build(volume);
      if(kind==='box')near(replay.area([10,0,40]),600);
    }finally{replay.app.dispose();}
    console.log('PASS',kind,operation,'preserved volume and replay');
  }finally{app.dispose();}
}
