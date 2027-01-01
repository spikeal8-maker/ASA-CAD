import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {capture,drivers,type Table} from '../../src/contracts/configurations';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {operationPreview} from '../../src/application/OperationPreview';
import {fixture} from './reference-fixture';

const bore=(x:number,width:number)=>({id:'feature.primitive' as const,payload:{
  kind:'cylinder' as const,cut:true,x,y:0,width,length:width,height:8,angle:0,wall:1,
}});
const t=fixture();
const {app,run,doc,save,build,runtime}=t;
const volume=(diameter:number)=>96*48*8-8*Math.PI*(36+diameter**2/4);
try{
  await run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
  await run(bore(-14,8));await run(bore(14,12));
  await build(volume(8));
  const [,small,large]=doc().features.map(f=>f.id);
  const fields=drivers(doc());
  const diameter=fields.find(d=>d.feature===small&&d.key==='profile.diameter')!.id;
  const x=fields.find(d=>d.feature===large&&d.key==='profile.X')!.id;
  const first=capture(fields,'Раздельно');
  const second=capture(fields,'Расширение');
  second.values[x]=-14;
  const table:Table={rows:[first,second],rules:[]};
  const activate=(i:number)=>commitPartEdit(app,doc(),{id:'feature.configure',payload:{table,activate:i}});
  const payload={featureId:small,op:'down' as const};
  const move={id:'feature.history' as const,payload};
  // Both variants are valid before the move. With the larger hole first,
  // the smaller cutter would find no material in the second variant.
  assert.ok(await activate(1));await build(volume(0));
  assert.ok(await activate(0));await build(volume(8));
  const before=save();
  await run({id:'feature.history',payload:{featureId:large,op:'rename',name:'Большое отверстие'}});
  const renamed=save();
  assert.ok((await app.undo()).ok);assert.equal(save(),before);
  await assert.rejects(operationPreview(doc(),payload,runtime),/Расширение.*материал/);
  await assert.rejects(commitPartEdit(app,doc(),move),/Расширение.*материал/);
  assert.equal(save(),before);await build(volume(8));
  assert.ok((await app.redo()).ok);assert.equal(save(),renamed);
  assert.ok((await app.undo()).ok);assert.equal(save(),before);
  assert.ok(await activate(1));await build(volume(0));
  assert.ok(await activate(0));

  // Matching rule results share one geometric check even if a large table
  // gives them different names. The very last row still gets verified.
  second.values[x]=14;second.values[diameter]=10;
  table.rows=[first,...Array.from({length:30},(_,i)=>capture(fields,'Копия '+i)),second];
  table.rules=[{enabled:true,from:diameter,operator:'>',threshold:9,to:x,value:-14}];
  assert.ok(await activate(31));await build(volume(0));
  assert.ok(await activate(0));await build(volume(8));
  const original=runtime.verifyHistoryMove.bind(runtime);
  let count=0;
  runtime.verifyHistoryMove=async(...args)=>{count++;return original(...args);};
  const withRules=save();
  await assert.rejects(commitPartEdit(app,doc(),move),/Расширение.*материал/);
  assert.equal(save(),withRules);assert.equal(count,2);

  // The new rule leaves a gap. Preserve every row and ID across reorder,
  // undo, redo, serialized reopen and subsequent variant activation.
  table.rules[0].value=3;
  assert.ok(await activate(0));
  const legal=save();
  const preview=await operationPreview(doc(),payload,runtime);
  assert.equal(save(),legal);
  assert.ok(await commitPartEdit(app,doc(),move));
  assert.deepEqual(doc(),preview);
  const moved=save();await build(volume(8));
  assert.ok((await app.undo()).ok);assert.equal(save(),legal);
  assert.ok((await app.redo()).ok);assert.equal(save(),moved);
  await app.replaceDocument(parseCadDocument(moved));
  assert.deepEqual(doc().features.slice(1).map(f=>f.id),[large,small]);
  assert.deepEqual(JSON.parse(String(doc().metadata.configurations)),table);
  assert.ok(await activate(31));await build(volume(10));
  assert.ok(await activate(0));assert.equal(save(),moved);

  // The result of an in-flight check cannot be written into another project.
  const replacement=structuredClone(doc());
  replacement.title='Новая вкладка';
  count=0;
  runtime.verifyHistoryMove=async(...args)=>{
    if(++count===2)await app.replaceDocument(replacement);
    else await original(...args);
  };
  const reverse={id:'feature.history' as const,payload:{featureId:small,op:'up' as const}};
  const stale=await app.execute(reverse);
  assert.equal(stale.error?.code,'CAD_OPERATION_SUPERSEDED');
  assert.deepEqual(doc(),replacement);assert.equal(app.getState().canUndo,false);
  runtime.verifyHistoryMove=original;

  const corrupt=structuredClone(doc());
  corrupt.metadata.configurations='{';
  await app.replaceDocument(corrupt);
  const text=save();
  await assert.rejects(commitPartEdit(app,doc(),reverse),/конфигурации/);
  assert.equal(save(),text);assert.equal(app.getState().canUndo,false);
  console.log('PASS history variants: preview, hidden widened bore, 32 rows, rules, deduplication, undo/redo, reopen, tab switch, invalid table');
}finally{app.dispose();}
