import assert from 'node:assert/strict';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {fixture} from './reference-fixture';

// A rejected change of history must not consume a previous standalone pick
// or resurrect redo that the pick already invalidated.
const t=fixture();
try{
  const {run,app,save,doc,build,pick}=t;
  await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  await run({id:'feature.primitive',payload:{
    kind:'box',cut:false,width:20,length:20,height:10,x:35,y:0,wall:1,angle:0,
  }});
  await run({id:'feature.primitive',payload:{
    kind:'cylinder',cut:true,width:4,length:4,height:10,x:38,y:0,wall:1,angle:0,
  }});
  const volume=27000-40*Math.PI;
  await build(volume);
  const [,boss,hole]=doc().features.map(f=>f.id);
  const before=save();
  await run({id:'feature.history',payload:{op:'rename',name:'Отверстие Ø4',featureId:hole}});
  assert.ok((await app.undo()).ok);
  assert.ok(app.getState().canRedo);
  const support=await app.captureReference(pick([0,5,10],'face'));
  const picked=save();
  assert.ok(!app.getState().canRedo);
  await assert.rejects(commitPartEdit(app,doc(),{
    id:'feature.history',payload:{featureId:boss,op:'suppress'},
  }),/материал/);
  assert.equal(save(),picked);
  assert.equal(doc().stableReferences.at(-1)?.id,support);
  assert.equal((await app.redo()).changed,false);
  assert.ok((await app.undo()).changed);
  assert.equal(save(),before);
  assert.ok((await app.redo()).changed);
  assert.equal(save(),picked);
  await build(volume);

  // The next command uses the older face. A more recent pick is unrelated.
  await app.captureReference(pick([-8,5,10],'face'));
  const both=save();
  await run({id:'sketch.create',payload:{support}});
  assert.ok((await app.discardLastChange()).ok);
  assert.equal(save(),both);

  // A sketch based on the fresh pick still rolls back atomically with it.
  const plane=await app.captureReference(pick([8,5,10],'face'));
  await run({id:'sketch.create',payload:{support:plane}});
  assert.ok((await app.discardLastChange()).ok);
  assert.equal(save(),both);
  assert.equal((await app.redo()).changed,false);
  await build(volume);
  console.log('PASS rollback: independent picks, previous face, fresh face, undo and redo with rejected history edit');
}finally{t.app.dispose();}
