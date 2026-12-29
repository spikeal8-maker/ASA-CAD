import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import { fixture, near } from './reference-fixture';
import type { ChangeInput } from '../../src/contracts/sketchChanges';
import type { CadPoint2 as P } from '../../src/contracts/sketch';

for (const mode of ['sketch.axisMark','sketch.virtualCorner','sketch.stretch','sketch.toSpline','sketch.rotate'] as const){
  const {app,run,doc,save,build}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const polyline=(points:P[])=>run({id:'sketch.shape',payload:{sketchId,mode:'sketch.polyline',points}});
    if(mode==='sketch.virtualCorner'){
      await polyline([[0,0],[4,0]]);await polyline([[8,6],[8,11]]);
    }else if(mode==='sketch.toSpline')await polyline([[0,0],[3,4],[8,1],[9,9]]);
    else if(mode==='sketch.axisMark')await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:10}});
    else await run({id:'sketch.rectangle',payload:{sketchId,origin:[0,0],width:20,height:10}});
    const entities=()=>doc().sketches[0].entities;
    const before=save();
    const entityIds=entities().map(e=>e.id);
    const payload:ChangeInput={sketchId,mode,entityIds,values:{angle:37,over:2,w:10,h:20,x:5,y:0,segments:24},copy:false,
      anchor:[20,5],picks:[]};
    await run({id:'sketch.change',payload});
    const after=save();
    assert.notEqual(after,before);
    parseCadDocument(after);
    const items=entities();
    assert.ok(entityIds.every(id=>items.some(e=>e.id===id)));
    if(mode==='sketch.axisMark')assert.equal(items.filter(e=>e.type==='line'&&e.data.construction).length,2);
    if(mode==='sketch.virtualCorner'){
      assert.equal(items.length,6);
      for(const e of items.slice(2)){
        assert.ok(e.type==='line'&&e.data.construction);
        assert.ok([e.data.from,e.data.to].some(p=>p[0]===8&&p[1]===0));
      }
    }
    if(mode==='sketch.toSpline'){
      assert.equal(items.length,24);
      assert.equal(doc().constraints.filter(c=>c.type==='coincident').length,23);
      assert.ok(items[7].type==='line');
      near(items[7].data.to[0],3);near(items[7].data.to[1],4);
    }
    await app.undo();assert.equal(save(),before);await app.redo();assert.equal(save(),after);
    if(mode==='sketch.rotate'||mode==='sketch.stretch'||mode==='sketch.axisMark'){
      await run({id:'feature.extrude',payload:{sketchId,distance:5}});
      await build(mode==='sketch.rotate'?1000:mode==='sketch.stretch'?1250:125*Math.PI);
    }
    console.log('PASS',mode);
  } finally {app.dispose();}
}
