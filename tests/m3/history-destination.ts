import assert from 'node:assert/strict';
import {parseCadDocument,type CadFeatureId,type CadSketchId} from '../../src';
import {planHistoryMove} from '../../src/contracts/featureHistory';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {operationPreview} from '../../src/application/OperationPreview';
import {boss} from './dependent-history-sample';
import {evidence,fixture} from './reference-fixture';
import {mountingPlate,mountingVolume} from './history-destination-sample';

const original=await mountingPlate();
const t=fixture(original);
try{
  const {app,doc,save,build,runtime}=t;
  const [base,left,pattern,chamfer,slot,right,bore]=original.features.map(f=>f.id);
  const plan=planHistoryMove(original,left,'down',right);
  assert.ok(plan.ok&&plan.review);
  assert.deepEqual(plan.destinations.map(d=>d.id),[slot,right]);
  assert.deepEqual(plan.dependentIds,[pattern,chamfer]);
  assert.deepEqual(plan.order,[base,slot,right,bore,left,pattern,chamfer]);
  await build(mountingVolume());
  const before=save();
  evidence('mounting-plate',before);
  const down={featureId:left,op:'down' as const,targetId:right};
  for(const payload of [
    {...down,op:'up' as const}, {...down,featureId:pattern},
    ...[left,pattern,chamfer,base,bore,'missing'].map(targetId=>({...down,targetId:targetId as CadFeatureId})),
  ]){
    assert.equal((await app.execute({id:'feature.history',payload})).ok,false);
    assert.equal(save(),before);assert.equal(app.getState().canUndo,false);
  }
  const muted=structuredClone(original);
  muted.features[4].suppressed=true;
  const denied=planHistoryMove(muted,left,'down',right);
  assert.ok(!denied.ok&&denied.reason.includes('Продольный паз'));
  const preview=await operationPreview(doc(),down,runtime);
  assert.equal(save(),before);
  assert.ok(await commitPartEdit(app,doc(),{id:'feature.history',payload:down}));
  assert.deepEqual(doc(),preview);
  assert.deepEqual(doc().features.map(f=>f.id),plan.order);
  assert.deepEqual(doc().stableReferences,original.stableReferences);
  assert.deepEqual(doc().sketches,original.sketches);
  const after=save();await build(mountingVolume());
  evidence('mounting-reordered',after);
  assert.ok((await app.undo()).ok);assert.equal(save(),before);
  assert.ok((await app.redo()).ok);assert.equal(save(),after);
  await app.replaceDocument(parseCadDocument(after));
  await build(mountingVolume());
  assert.equal((await app.execute({id:'feature.history',payload:down})).ok,false);
  assert.equal(save(),after);
  assert.ok(await commitPartEdit(app,doc(),{id:'feature.editParameter',payload:{featureId:pattern,values:{distance:7}}}));
  await build(mountingVolume(7));
  const edited=save();
  evidence('mounting-deeper',edited);
  await app.replaceDocument(parseCadDocument(edited));
  await build(mountingVolume(7));
  const up={featureId:left,op:'up' as const,targetId:slot};
  assert.ok(await commitPartEdit(app,doc(),{id:'feature.history',payload:up}));
  assert.deepEqual(doc().features.map(f=>f.id),original.features.map(f=>f.id));
  await build(mountingVolume(7));
  assert.ok(await commitPartEdit(app,doc(),{id:'feature.editParameter',payload:{featureId:pattern,values:{distance:6}}}));
  await build(mountingVolume());
  assert.equal(save(),before);
  console.log('PASS pattern + C0.6 across slot and counterbore group, undo, redo, reload, depth 6→7→6, inverse',mountingVolume());
}finally{t.app.dispose();}

const stock={id:'feature.box' as const,payload:{sizeX:96,sizeY:48,sizeZ:8}};
for(const middle of [true,false]){
  const trial=fixture();
  const {app,doc,run,build,save,runtime}=trial;
  try{
    await run(stock);await run(boss(-24,20,20));
    const overlap=boss(-22,8,24),free=boss(24,16,16);
    await run(middle?overlap:free);await run(middle?free:overlap);
    await build();
    const before=save(),volume=app.getModelVolume()!;
    const payload={featureId:doc().features[1].id,op:'down' as const,targetId:doc().features[3].id};
    await assert.rejects(operationPreview(doc(),payload,runtime),/материал операции/);
    await assert.rejects(commitPartEdit(app,doc(),{id:'feature.history',payload}),/материал операции/);
    assert.equal(save(),before);await build(volume);
  }finally{app.dispose();}
}
console.log('PASS reject overlapping intermediate or target feature, including identical final union');

const trial=fixture();
try{
  const {app,doc,run,build,save,pick}=trial;
  await run(stock);await build();
  const support=await app.captureReference(pick([-24,0,8],'face'));
  const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
  await run({id:'sketch.circle',payload:{sketchId,center:[-24,0],diameter:8}});
  await run({id:'feature.cutExtrude',payload:{sketchId,end:'blind',distance:3,anchor:'support'}});
  await run({id:'feature.primitive',payload:{
    kind:'cylinder',cut:true,x:-24,y:0,width:8,length:8,height:8,angle:0,wall:1,
  }});
  await build();
  const cap=await app.executeReferenced([pick([-24,4,8])],references=>({
    id:'feature.chamfer',payload:{distance:.7,references},
  }));
  assert.ok(cap.ok,cap.error?.message);
  await run(boss(24,18,17));await build();
  const before=save(),featureId=doc().features[2].id;
  await assert.rejects(commitPartEdit(app,doc(),{id:'feature.history',payload:{featureId,op:'down'}}),/существовало/);
  assert.equal(save(),before);
  console.log('PASS pre-existing rim is not attributed to the second cut');
}finally{trial.app.dispose();}

for(const ellipse of [false,true]){
  const {app,run,doc,save,build}=fixture();
  try{
    await run(stock);
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{
      sketchId,mode:ellipse?'sketch.ellipse':'sketch.controlSpline',segments:ellipse?13:12,
      points:ellipse?[[-24,0],[-12,0],[-24,5]]:[[-36,-5],[-24,10],[-12,-5]],
    }});
    if(!ellipse)await run({id:'sketch.line',payload:{sketchId,from:[-12,-5],to:[-36,-5]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:14}});
    await run(boss(0,10,12));await run(boss(24,18,17));
    const volume=96*48*8+(ellipse?Math.PI*12*5:24*15/3)*6+10*20*4+18*20*9;
    await build(volume);
    const before=save(),[,featureId,b,c]=doc().features.map(f=>f.id);
    const move=(op:'up'|'down',targetId:CadFeatureId)=>commitPartEdit(app,doc(),{
      id:'feature.history',payload:{featureId,op,targetId},
    });
    assert.ok(await move('down',c));
    assert.equal(doc().features.at(-1)?.id,featureId);await build(volume);
    await app.replaceDocument(parseCadDocument(save()));
    assert.ok(await move('up',b));
    await build(volume);assert.equal(save(),before);
    await run(boss(-24,8,18));await build();
    const saved=save();
    await assert.rejects(move('down',doc().features.at(-1)!.id),/материал операции/);
    assert.equal(save(),saved);
    console.log('PASS exact profile, inverse, reload, reject overlap',ellipse?'ellipse':'quadratic',volume);
  }finally{app.dispose();}
}
