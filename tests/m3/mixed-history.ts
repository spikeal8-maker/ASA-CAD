import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {objectsOf} from '../../src/contracts/objects';
import {box,fixture,source} from './reference-fixture';

const initial=fixture();
try{
  await initial.run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  await initial.build(24000);
  const a=box(10,8,50);
  assert.ok(initial.app.getCommandAvailability('feature.objects').enabled);
  await initial.run(source(a));await initial.build(27200);
  const saved=initial.save();
  const part=parseCadDocument(saved);
  assert.ok(part.kind==='part');
  const second=fixture(part);
  try{
    const {app,doc,run,build,core,save}=second;
    await build(27200);
    const provider=new OpenCascadePartRenderAdapter(core);
    const model=()=>provider.getRenderModel(doc())!;
    const ids=[part.bodies[0].id,a.id];
    assert.deepEqual(model().meshes.map(m=>m.meshId),ids);
    assert.ok(provider.exportStep(doc(),ids).length>600);
    const b={...box(14,8,54),id:a.id};
    await run(source(b));await build(28480);
    await run({id:'feature.editParameter',payload:{featureId:doc().features[0].id,values:{distance:15}}});
    await build(40480);
    const before=structuredClone(doc().features[0]);
    assert.deepEqual(model().meshes.map(m=>m.meshId),ids);
    const dup=JSON.parse(save());
    dup.features.push({...dup.features[1],id:'feature_copy'});
    assert.throws(()=>parseCadDocument(JSON.stringify(dup)));
    await run(source());await build(36000);
    assert.deepEqual(doc().features,[before]);
    assert.equal(objectsOf(doc()),undefined);
    assert.equal(doc().bodies[0].id,ids[0]);
    assert.ok((await app.undo()).ok);await build(40480);
    assert.ok((await app.redo()).ok);await build(36000);
    assert.equal(model().meshes.length,1);
    console.log('PASS mixed history: STEP, base and new body, resize, duplicate rejection, delete, undo, redo');
  }finally{second.app.dispose();}
}finally{initial.app.dispose();}
