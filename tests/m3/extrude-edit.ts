import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl, OpenCascadePartRuntime, PlaneGCSSketchSolverRuntime, SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument, parseCadDocument, serializeCadDocument,
  type CadFeatureId, type CadPartDocument, type CadSketchId,
} from '../../src';
import { OpenCascadePartRenderAdapter } from '../../src/runtime/OpenCascadePartRenderAdapter';

const oc = await initOpenCascade();
function fixture(part = createEmptyCadDocument('part', {title:'Пластина с вырезом'})) {
  const core = new OpenCascadePartRuntime(oc);
  const app = new CadApplicationImpl(part,
    new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime()));
  const doc = () => app.getDocument() as CadPartDocument;
  const save = () => serializeCadDocument(doc());
  async function run(command: Parameters<typeof app.execute>[0]) {
    const result = await app.execute(command);
    assert.ok(result.ok, result.error?.message);
    return result;
  }
  async function check(expected: number, low: number, high: number) {
    await run({id:'document.rebuild',payload:{}});
    const volume = app.getModelVolume();
    assert.ok(volume && Math.abs(volume-expected)<.001, `volume ${volume} instead of ${expected}`);
    const model = new OpenCascadePartRenderAdapter(core).getRenderModel(doc());
    assert.ok(model && Math.abs(model.bounds.minZ-low)<.001 && Math.abs(model.bounds.maxZ-high)<.001);
  }
  return {app,doc,save,run,check};
}

const {app,doc,save,run,check} = fixture();
try {
  await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  const base = doc().features[0].id;
  const outline = doc().sketches[0].id;
  const sketchId = (await run({id:'sketch.create',payload:{support:'XY'}})).createdIds![0] as CadSketchId;
  await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:8}});
  await run({id:'sketch.finish',payload:{sketchId}});
  const cut = (await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}})).createdIds![0] as CadFeatureId;
  const identities = () => [doc().features, doc().bodies, doc().sketches].map(list => list.map(e => e.id));
  const original = identities();
  const section = 60*40, hole = 16*Math.PI;
  const through = {id:'feature.cutExtrude',payload:{sketchId,editId:cut,end:'through-all'}} as const;
  const blind = {id:'feature.cutExtrude',payload:{sketchId,editId:cut,end:'blind',distance:4}} as const;
  const raise = {id:'feature.extrude',payload:{sketchId:outline,editId:base,distance:16}} as const;
  await check((section-hole)*10,0,10);
  const before = save();
  assert.deepEqual(await run(through), {ok:true,changed:false});
  assert.deepEqual(await run(raise), {ok:true,changed:true});
  await check((section-hole)*16,0,16);
  const taller = save();
  assert.ok((await app.undo()).ok);
  assert.equal(save(),before);
  await check((section-hole)*10,0,10);
  assert.ok((await app.redo()).ok);
  assert.equal(save(),taller);
  await run({id:raise.id,payload:{...raise.payload,reverse:true}});
  await check((section-hole)*16,-16,0);
  await run({id:raise.id,payload:{...raise.payload,symmetric:true}});
  await check((section-hole)*16,-8,8);
  await run({id:raise.id,payload:{...raise.payload,symmetric:false,reverse:false}});
  assert.deepEqual(await run(blind), {ok:true,changed:true});
  assert.equal(doc().features[1].parameters.anchor,'profile');
  await check(section*16-hole*4,0,16);
  assert.deepEqual(await run(blind), {ok:true,changed:false});
  await run({id:blind.id,payload:{...blind.payload,distance:7}});
  await check(section*16-hole*7,0,16);
  const stored = save();
  assert.ok(!stored.includes('editId'));
  assert.deepEqual(identities(),original);
  const parsed = parseCadDocument(stored);
  assert.equal(parsed.kind,'part');
  const copy = fixture(parsed);
  try {
    await copy.check(section*16-hole*7,0,16);
    assert.equal(copy.save(),stored);
    await copy.run(through);
    assert.deepEqual(copy.doc().features[1].parameters,{sketchId,end:'through-all'});
    await copy.check((section-hole)*16,0,16);
    assert.ok((await copy.app.undo()).ok);
    assert.equal(copy.save(),stored);
  } finally {copy.app.dispose();}
  for(const patch of [{editId:base},{editId:'missing'},{sketchId:outline},{distance:NaN},{distance:0},
      {distance:Infinity},{entrySide:'max'},{hole:{}},{bottom:'cone'},{coneAngle:90},{entryPosition:4}]){
    const result = await app.execute({id:blind.id,payload:{...blind.payload,...patch} as typeof blind.payload});
    assert.equal(result.ok,false);
    assert.equal(save(),stored);
  }
  for(const patch of [{editId:cut},{sketchId},{distance:-1},{distance:NaN},{symmetric:true,reverse:true}]){
    const result = await app.execute({id:raise.id,payload:{...raise.payload,...patch}});
    assert.equal(result.ok,false);
    assert.equal(save(),stored);
  }
  console.log('Extrusion edits preserve identities, recompute downstream cut, undo/redo and reopen PASS');

  const oldPart = structuredClone(doc());
  delete oldPart.features[1].parameters.anchor;
  const old = fixture(oldPart);
  try {
    const before = old.save();
    const confirm = await old.run({id:blind.id,payload:{...blind.payload,distance:7}});
    assert.equal(confirm.changed,false);
    assert.equal(old.save(),before);
    await old.check(section*16,0,16);
  } finally {old.app.dispose();}

  const legacy = structuredClone(doc());
  legacy.features[0].parameters.legacyLabel='сохранить';
  legacy.features[0].parameters.requireGrowth=true;
  const protectedApp=fixture(legacy);
  try {
    await protectedApp.run({id:raise.id,payload:{...raise.payload,distance:20}});
    assert.equal(protectedApp.doc().features[0].parameters.legacyLabel,'сохранить');
    assert.equal(protectedApp.doc().features[0].parameters.requireGrowth,true);
    for(const field of ['hole','entrySide','entryPosition','bottom','coneAngle']){
      const special = protectedApp.doc().features[1].parameters;
      special[field]='restricted';
      const before=protectedApp.save();
      assert.equal((await protectedApp.app.execute(through)).ok,false);
      assert.equal(protectedApp.save(),before);
      delete special[field];
    }
    protectedApp.doc().features[1].suppressed=true;
    assert.equal((await protectedApp.app.execute(through)).ok,false);
    console.log('Special operations protected and unrelated parameters preserved PASS');
  } finally {protectedApp.app.dispose();}
} finally { app.dispose(); }

const mounted=fixture();
try{
  const {app,doc,save,run,check}=mounted;
  await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
  const sourceFeatureId=doc().features[0].id;
  const outline=doc().sketches[0].id;
  await check(24000,0,10);
  const selected=await app.executeReferenced([{
    sourceFeatureId,semanticRole:'sketch-support-face',kind:'face',point:[0,0,10],
  }],([support])=>({id:'sketch.create',payload:{support}}));
  assert.ok(selected.ok,selected.error?.message);
  const sketchId=doc().sketches[1].id;
  await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:8}});
  await run({id:'sketch.finish',payload:{sketchId}});
  const cut=(await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}})).createdIds![0] as CadFeatureId;
  await check(24000-160*Math.PI,0,10);
  await run({id:'feature.cutExtrude',payload:{sketchId,editId:cut,end:'blind',distance:6}});
  assert.equal(doc().features[1].parameters.anchor,'support');
  await check(24000-96*Math.PI,0,10);
  const support=doc().sketches[1].support;
  const ref=doc().stableReferences.find(r=>r.id===support)!;
  assert.ok(ref);
  const first=save();
  await run({id:'feature.extrude',payload:{sketchId:outline,editId:sourceFeatureId,distance:16}});
  await check(38400-96*Math.PI,0,16);
  assert.equal(doc().sketches[1].support,support);
  assert.equal(doc().stableReferences.length,1);
  assert.equal(doc().stableReferences[0].ownerFeatureId,sourceFeatureId);
  assert.equal(doc().features[1].id,cut);
  const stored=save();
  const parsed=parseCadDocument(stored);
  assert.equal(parsed.kind,'part');
  const reopened=fixture(parsed);
  try{
    await reopened.check(38400-96*Math.PI,0,16);
    assert.equal(reopened.doc().sketches[1].support,support);
    await reopened.run({id:'feature.extrude',payload:{sketchId:outline,editId:sourceFeatureId,distance:4}});
    const failed=await reopened.app.execute({id:'document.rebuild',payload:{}});
    assert.equal(failed.ok,false);
    assert.ok((await reopened.app.discardLastChange()).ok);
    assert.equal(reopened.save(),stored);
    await reopened.check(38400-96*Math.PI,0,16);
  }finally{reopened.app.dispose();}
  assert.ok((await app.undo()).ok);
  assert.equal(save(),first);
  await check(24000-96*Math.PI,0,10);
  console.log('Face-supported cut follows edited extrusion PASS');
}finally{mounted.app.dispose();}
