import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {historyBlocker,type HistoryChange} from '../../src/contracts/featureHistory';
import {evidence,fixture} from './reference-fixture';
import {profileNodes} from '../../src/web/vassalite/profileNodes';
import {openDraft} from '../../src/web/launcher/openDraft';

const stock={id:'feature.box' as const,payload:{sizeX:60,sizeY:40,sizeZ:10}};
const bore=(x:number,width=8)=>({id:'feature.primitive' as const,
  payload:{kind:'cylinder' as const,cut:true,x,y:0,width,length:width,height:10,wall:1,angle:0}});
const command=(payload:HistoryChange)=>({id:'feature.history' as const,payload});
const edit=(f:ReturnType<typeof fixture>,change:HistoryChange)=>commitPartEdit(f.app,f.doc(),command(change));
const one=24000-160*Math.PI,two=one-160*Math.PI,rounded=two-60*(4-Math.PI);

const initial=fixture();
try{
  const {app,run,doc,save,build}=initial;
  await run(stock);
  await run(bore(-15));
  await run(bore(15));
  await build(two);
  const [base,a,b]=doc().features.map(f=>f.id);
  const unchanged=save();
  for(const refs of [null,undefined]){
    const raw=JSON.parse(unchanged);
    raw.schemaVersion=3;raw.features[0].inputReferences=refs;
    const load=()=>openDraft(new File([JSON.stringify(raw)],'legacy.asa-cad.json'));
    const {doc:old}=await load();
    assert.ok(old.kind==='part');
    assert.deepEqual(old,JSON.parse(unchanged));
    assert.equal(historyBlocker(old,b,'suppress'),undefined);
    raw.features[0].type='chamfer';
    await assert.rejects(load(),/восстановить ссылки/);
    raw.schemaVersion=4;raw.features[0].type='extrude';
    assert.match(historyBlocker(raw,b,'remove')!,/связях/);
    assert.equal(raw.features[0].inputReferences,refs);
  }
  for(const payload of [
    {op:'suppress',featureId:base},{op:'down',featureId:base},{op:'up',featureId:a},
    {op:'down',featureId:b},{op:'restore',featureId:a},
    ...['','  ','x'.repeat(97),'A\nB'].map(name=>({op:'rename',name,featureId:a})),
    {op:'remove',featureId:b},{op:'bogus',featureId:b},
  ]){
    assert.equal((await app.execute(command(payload as HistoryChange))).ok,false);
    assert.equal(save(),unchanged);
  }
  const name={op:'rename' as const,featureId:a,name:'  Крепёж Ø8  '};
  assert.ok(await edit(initial,name));
  assert.equal(doc().features[1].name,'Крепёж Ø8');
  assert.equal((await app.execute(command(name))).changed,false);
  const named=save();
  const sketches=structuredClone(doc().sketches),dimensions=structuredClone(doc().dimensions);
  assert.ok(await edit(initial,{op:'up',featureId:b}));
  const moved=save();
  assert.deepEqual(doc().features.map(f=>f.id),[base,b,a]);
  assert.deepEqual(doc().sketches,sketches);
  assert.deepEqual(doc().dimensions,dimensions);
  await build(two);
  assert.ok((await app.undo()).ok);assert.equal(save(),named);
  assert.ok((await app.redo()).ok);assert.equal(save(),moved);
  assert.ok(await edit(initial,{op:'down',featureId:b}));
  assert.equal(save(),named);
  assert.ok((await app.undo()).ok);assert.equal(save(),moved);
  assert.ok(await commitPartEdit(app,doc(),{id:'feature.remove',payload:{ids:[a]}}));
  await build(one);
  assert.deepEqual(doc().sketches,sketches);
  assert.deepEqual(doc().dimensions,dimensions);
  assert.ok((await app.undo()).ok);assert.equal(save(),moved);
  assert.ok(await edit(initial,{op:'suppress',featureId:a}));
  await build(one);
  const inactive=save();
  evidence('disabled',inactive);
  assert.ok((await app.undo()).ok);assert.equal(save(),moved);
  assert.ok((await app.redo()).ok);assert.equal(save(),inactive);
  const parsed=parseCadDocument(inactive);
  assert.ok(parsed.kind==='part');
  const reopened=fixture(parsed);
  try{
    await reopened.build(one);
    assert.ok(await edit(reopened,{op:'restore',featureId:a}));
    await reopened.build(two);
    assert.equal(reopened.save(),moved);
    const r=await reopened.app.executeReferenced([reopened.pick([0,-20,10])],references=>({
      id:'feature.fillet',payload:{references,radius:2},
    }));
    assert.ok(r.ok,r.error?.message);
    await reopened.build(rounded);
    const blend=reopened.doc().features.at(-1)!.id;
    const complete=reopened.save();
    assert.match(historyBlocker(reopened.doc(),a,'up')!,/зависит/);
    await assert.rejects(edit(reopened,{op:'suppress',featureId:a}),/зависит/);
    assert.equal(reopened.save(),complete);
    assert.ok(await edit(reopened,{op:'suppress',featureId:blend}));
    assert.match(historyBlocker(reopened.doc(),a,'remove')!,/зависит/);
    await assert.rejects(commitPartEdit(reopened.app,reopened.doc(),{id:'feature.remove',payload:{ids:[a]}}),/зависит/);
    const broken=structuredClone(reopened.doc());
    broken.stableReferences=[];
    assert.match(historyBlocker(broken,blend,'restore')!,/ссылка/);
    assert.ok(await edit(reopened,{op:'suppress',featureId:a}));
    await reopened.build(one);
    const both=reopened.save();
    evidence('both-disabled',both);
    await assert.rejects(edit(reopened,{op:'restore',featureId:blend}),/Крепёж/);
    assert.equal(reopened.save(),both);
    assert.ok(await edit(reopened,{op:'restore',featureId:a}));
    assert.ok(await edit(reopened,{op:'restore',featureId:blend}));
    await reopened.build(rounded);
    assert.equal(reopened.save(),complete);
    evidence('restored',complete);
    const support=await reopened.app.captureReference(reopened.pick([2,4,10],'face'));
    const sketchId=await reopened.run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await reopened.run({id:'sketch.circle',payload:{sketchId,center:[2,4],diameter:5}});
    await reopened.run({id:'sketch.finish',payload:{sketchId}});
    const attached=reopened.save();
    await assert.rejects(edit(reopened,{op:'suppress',featureId:blend}),/опорой эскиза/);
    assert.equal(reopened.save(),attached);
    console.log('PASS history: rename, reorder, undo/redo, suppress, reopen, restore, R2 dependencies and sketch support');
  }finally{reopened.app.dispose();}
}finally{initial.app.dispose();}

// No explicit reference from the XY bore to its stock. OCC must reject a
// replay where the bore misses the remaining material and retain redo.
const trial=fixture();
try{
  const {app,run,build,doc,save}=trial;
  await run(stock);
  await run({id:'feature.primitive',payload:{
    kind:'box',cut:false,width:20,length:20,height:10,x:35,y:0,wall:1,angle:0,
  }});
  await run(bore(38,4));
  const volume=27000-40*Math.PI;
  await build(volume);
  const [,boss,hole]=doc().features.map(f=>f.id);
  const original=save();
  assert.ok(await edit(trial,{op:'rename',featureId:hole,name:'Отверстие Ø4'}));
  const changed=save();
  assert.ok((await app.undo()).ok);
  await assert.rejects(edit(trial,{op:'suppress',featureId:boss}),/материал/);
  assert.equal(save(),original);
  await build(volume);
  assert.ok((await app.redo()).ok);
  assert.equal(save(),changed);
  await build(volume);
  console.log('PASS history: OCC refused detached bore, original volume, document and redo preserved');
}finally{trial.app.dispose();}

const plate=fixture();
try{
  const {app,run,doc,save,build}=plate;
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  await run({id:'sketch.rectangle',payload:{sketchId,origin:[-30,-20],width:60,height:40}});
  await run({id:'sketch.circle',payload:{sketchId,center:[22,0],diameter:6}});
  await run({id:'feature.extrude',payload:{sketchId,distance:10}});
  const before=save();
  const m=profileNodes(doc(),doc().sketches[0]);
  const drag=(x:number)=>commitPartEdit(app,doc(),{id:'sketch.change',payload:m.input(m.drag(m.points,1,[x,-20]))});
  await assert.rejects(drag(10),/вложенность/);
  assert.equal(save(),before);
  assert.ok(await drag(28));
  await build(23200-90*Math.PI);
  console.log('PASS history: vertex drag preserves bore');
}finally{plate.app.dispose();}
