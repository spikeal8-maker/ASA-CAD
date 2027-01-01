import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {operationPreview} from '../../src/application/OperationPreview';
import {historyBlocker,planHistoryMove} from '../../src/contracts/featureHistory';
import {boss,dependentHistorySample,dependentHistoryVolume} from './dependent-history-sample';
import {fixture,near} from './reference-fixture';

const original=await dependentHistorySample();
const [base,parent,child,round,bevel,other]=original.features.map(f=>f.id);
const down={featureId:parent,op:'down' as const},up={...down,op:'up' as const};
const move={id:'feature.history' as const,payload:down};
const live=fixture(original),worker=fixture();
try{
  const {app,save,doc,build}=live;
  await build(dependentHistoryVolume);
  const before=save();
  const plan=planHistoryMove(doc(),parent,'down');
  assert.ok(plan.ok);
  assert.deepEqual(plan.group,original.features.slice(1,5).map(({id,name})=>({id,name})));
  assert.deepEqual(plan.dependentIds,[child,round,bevel]);
  assert.deepEqual(plan.order,[base,other,parent,child,round,bevel]);
  for(const id of [child,round,bevel]){
    const childPlan=planHistoryMove(doc(),id,'down');
    assert.ok(!childPlan.ok&&childPlan.leader===parent);
    assert.match(historyBlocker(doc(),id,'up')!,/зависим/);
    await assert.rejects(commitPartEdit(app,doc(),{id:'feature.history',payload:{featureId:id,op:'up'}}));
  }
  const preview=await operationPreview(doc(),down,worker.runtime);
  assert.ok((await worker.runtime.recompute(preview)).ok);
  near(worker.core.getLastAnalysis()!.volume,dependentHistoryVolume);
  assert.equal(save(),before);
  assert.ok(!app.getState().canUndo);
  assert.ok(await commitPartEdit(app,doc(),move));
  assert.deepEqual(doc(),preview);
  assert.deepEqual(doc().features.map(f=>f.id),plan.order);
  assert.deepEqual(doc().stableReferences,original.stableReferences);
  await build(dependentHistoryVolume);
  const after=save();
  assert.ok((await app.undo()).ok);assert.equal(save(),before);
  assert.ok((await app.redo()).ok);assert.equal(save(),after);
  await app.replaceDocument(parseCadDocument(after));
  await build(dependentHistoryVolume);
  assert.ok(await commitPartEdit(app,doc(),{id:'feature.editParameter',payload:{
    featureId:child,values:{distance:11},
  }}));
  await build(dependentHistoryVolume+75*Math.PI);
  assert.ok((await app.undo()).ok);assert.equal(save(),after);
  assert.ok(await commitPartEdit(app,doc(),{id:'feature.history',payload:up}));
  assert.equal(save(),before);
  await build(dependentHistoryVolume);
  console.log('PASS grouped move, R2, C1, preview, undo/redo, reopen, child 8→11 mm and inverse order',dependentHistoryVolume);
}finally{live.app.dispose();worker.app.dispose();}

// A later branch is outside both exchanged groups. Its own edge reference
// and material contribution must survive, even when its owner does not move.
{
  const {app,save,doc,build,pick,run}=fixture(original);
  try{
    await run(boss(0,8,15));
    await build(dependentHistoryVolume+1120);
    const r=await app.executeReferenced([pick([0,-10,15])],references=>({id:'feature.fillet',payload:{radius:1,references}}));
    assert.ok(r.ok,r.error?.message);
    const volume=dependentHistoryVolume+1120-8*(1-Math.PI/4);
    await build(volume);
    const before=save();
    assert.ok(await commitPartEdit(app,doc(),move));
    await build(volume);
    assert.ok(await commitPartEdit(app,doc(),{id:'feature.history',payload:up}));
    assert.equal(save(),before);
    const damaged=structuredClone(doc());
    (damaged.stableReferences.at(-1)!.locator.mid as number[])[0]+=.01;
    await app.replaceDocument(damaged);
    const changed=save();
    assert.equal((await app.execute(move)).ok,false);
    assert.equal(save(),changed);
    console.log('PASS later branch R1, full solid equality, rejected displaced downstream edge');
  }finally{app.dispose();}
}

for(const bad of ['cycle','missing','ambiguous','disabled','duplicate'] as const){
  const damaged=structuredClone(original);
  const support=damaged.stableReferences[0];
  if(bad==='cycle')support.ownerFeatureId=child;
  if(bad==='missing')delete support.ownerFeatureId;
  if(bad==='ambiguous'){
    const ref=damaged.stableReferences.find(r=>r.locator.kind==='edge')!;
    (ref.locator.mid as number[])[0]+=.01;
  }
  if(bad==='disabled')damaged.features[1].suppressed=true;
  if(bad==='duplicate')damaged.features[5].id=parent;
  const test=fixture(damaged);
  try{
    const before=structuredClone(test.doc());
    const result=await test.app.execute(move);
    assert.equal(result.ok,false,bad);
    assert.ok(result.error?.message);
    assert.equal(test.app.getState().canUndo,false);
    assert.deepEqual(test.doc(),before);
  }finally{test.app.dispose();}
}
console.log('PASS cyclic, missing, displaced, inactive and duplicate sources are rejected before publishing');

{
  const {app,save,doc,build,pick,run}=fixture();
  try{
    await run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
    const bore=(x:number)=>({id:'feature.primitive' as const,payload:{
      kind:'cylinder' as const,cut:true,x,y:0,width:8,length:8,height:8,angle:0,wall:1,
    }});
    await run(bore(-24));await build();
    const r=await app.executeReferenced([pick([-24,4,8])],references=>({id:'feature.chamfer',payload:{distance:1,references}}));
    assert.ok(r.ok,r.error?.message);
    await run(bore(24));
    const volume=36864-Math.PI*(2*16*8+4+1/3);
    await build(volume);
    const before=save();
    const featureId=doc().features[1].id;
    for(const op of ['down','up'] as const){
      assert.ok(await commitPartEdit(app,doc(),{id:'feature.history',payload:{op,featureId}}));
      await build(volume);
    }
    assert.equal(save(),before);
    console.log('PASS through-bore and C1 on circular rim cross independent bore and return');
  }finally{app.dispose();}
}

for(const overlap of [false,true]){
  const t=fixture(),{doc,run,build,save,app,pick}=t;
  try{
    await run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
    await run(boss(-24,24,20));await build(42624);
    const support=await app.captureReference(pick([-24,0,20],'face'));
    await run(boss(0,8,13));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[-24,0],diameter:8}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    await run(boss(overlap?-12:24,12,16));await build();
    const [,featureId,between,cut]=doc().features.map(f=>f.id);
    const initial=save();
    const plan=planHistoryMove(doc(),featureId,'down');
    assert.ok(plan.ok);
    assert.deepEqual(plan.group.map(s=>s.id),[featureId,between,cut]);
    assert.deepEqual(plan.dependentIds,[cut]);
    const change=(op:'up'|'down')=>commitPartEdit(app,doc(),{id:'feature.history',payload:{op,featureId}});
    if(overlap){
      await assert.rejects(change('down'),/материал|геометр|опорн/);
      assert.equal(save(),initial);
      assert.ok((await app.undo()).ok);
      assert.equal(doc().features.length,4);
      assert.ok((await app.redo()).ok);
    }else{
      assert.ok(await change('down'));
      await build(42624+800-320*Math.PI+1920);
      assert.ok(await change('up'));
    }
    assert.equal(save(),initial);
    console.log('PASS intervening operation, attached bore, inverse & overlap guard',overlap);
  }finally{app.dispose();}
}

// A changed contribution can hide behind identical final geometry, even
// without explicit graph edges between two touching additions or cuts.
for(const cut of [false,true]){
  const t=fixture();
  try{
    await t.run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
    for(const k of [-1,1])await t.run(cut?{id:'feature.primitive',payload:{
      kind:'cylinder',cut:true,x:k*4,y:0,width:16,length:16,height:8,angle:0,wall:1,
    }}:boss(k*6,24,18-2*k));
    await t.build();
    const before=t.save(),volume=t.app.getModelVolume()!;
    const payload={featureId:t.doc().features[1].id,op:'down' as const};
    await assert.rejects(commitPartEdit(t.app,t.doc(),{id:'feature.history',payload}),/материал операции/);
    assert.equal(t.save(),before);
    await t.build(volume);
  }finally{t.app.dispose();}
}
console.log('PASS overlapping neighbours rejected without explicit references');
