import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import { fixture, near } from './reference-fixture';
import type { ChangeInput, SketchChange } from '../../src/contracts/sketchChanges';

function edit(sketchId:CadSketchId,mode:SketchChange,entityIds:ChangeInput['entityIds'],values:ChangeInput['values']){
  return {id:'sketch.change',payload:{sketchId,mode,entityIds,values,copy:false,anchor:[0,0],picks:[[15,0],[20,5]]}} as const;
}

for(const mode of ['sketch.chamfer','sketch.chamferAngle','sketch.chamfer2','sketch.scale','sketch.move'] as const) {
  const {app,run,doc,save,build}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[0,0],width:20,height:10}});
    const entities=doc().sketches[0].entities;
    const ids=entities.map(e=>e.id);
    const bevel=mode.startsWith('sketch.chamfer');
    const before=save();
    const cmd=edit(sketchId,mode,bevel?ids.slice(0,2):ids,{d:2,d2:4,angle:30,scale:2,x:3,y:7});
    if (bevel) {
      const bad=structuredClone(cmd);
      bad.payload.values.d=300;
      assert.equal((await app.execute(bad)).ok,false);
      assert.equal(save(),before);
    }
    await run(cmd);
    const result=doc().sketches[0].entities;
    assert.equal(result.length,bevel?5:4);
    if(mode==='sketch.move')assert.deepEqual((result[0].data as {from:number[]}).from,[3,7]);
    await app.undo();
    assert.deepEqual(doc().sketches[0].entities,entities);
    await app.redo();
    assert.deepEqual(doc().sketches[0].entities,result);
    await app.replaceDocument(parseCadDocument(save()));
    const b=mode==='sketch.chamferAngle'?2*Math.tan(Math.PI/6):mode==='sketch.chamfer2'?4:2;
    const area=bevel?200-b:mode==='sketch.scale'?800:200;
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:5}});
    await build(area*5);
    console.log('PASS',mode,'undo/redo, save/reopen, OCC',area*5);
  } finally {app.dispose();}
}

for(const mode of ['sketch.mirror','sketch.patternGrid','sketch.patternCircle','sketch.split'] as const) {
  const {app,run,doc,save}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'YZ'}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[10,0],diameter:4}});
    await run({id:'sketch.line',payload:{sketchId,from:[0,-10],to:[0,10]}});
    const ids=doc().sketches[0].entities.map(e=>e.id);
    if(mode==='sketch.split')await run({id:'sketch.line',payload:{sketchId,from:[0,0],to:[15,0]}});
    const before=structuredClone(doc().sketches[0].entities);
    await run(edit(sketchId,mode,mode==='sketch.mirror'?ids:[ids[0]],{rows:2,cols:3,dx:6,dy:8,count:4,angle:360}));
    const target=structuredClone(doc().sketches[0].entities);
    const circles=target.filter(e=>e.type==='circle');
    if(mode==='sketch.split') {
      assert.equal(target.filter(e=>e.type==='arc').length,2);
      for(const e of target)if(e.type==='arc')near(e.data.endAngle-e.data.startAngle,Math.PI);
      const lineId=target[2].id;
      await run(edit(sketchId,mode,[lineId],{}));
      assert.equal(doc().sketches[0].entities.filter(e=>e.type==='line').length,4);
      await app.undo();
    }
    if(mode==='sketch.mirror') assert.deepEqual(circles[1].data.center,[-10,0]);
    if(mode==='sketch.patternGrid') {
      assert.equal(circles.length,6);
      assert.deepEqual(circles[5].data.center,[22,8]);
    }
    if(mode==='sketch.patternCircle'){
      assert.equal(circles.length,4);
      near(circles[3].data.center[0],0);
      near(circles[3].data.center[1],-10);
    }
    await app.undo();
    assert.deepEqual(doc().sketches[0].entities,before);
    await app.redo();
    await app.replaceDocument(parseCadDocument(save()));
    assert.deepEqual(doc().sketches[0].entities,target);
    console.log('PASS',mode,'undo/redo, save/reopen');
  } finally {app.dispose();}
}
