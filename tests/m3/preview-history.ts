import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {operationPreview} from '../../src/application/OperationPreview';
import {projectionBox} from '../../src/application/ProjectionRefresh';
import {projectSketch} from '../../src/application/SketchProjection';
import {facesOf,surfacePaths} from '../../src/application/SketchSurfaceCurves';
import {faceKey,branchKey} from '../../src/application/SpatialRefresh';
import {xyz} from '../../src/contracts/construction/geometry';
import {historyBlocker,type HistoryChange} from '../../src/contracts/featureHistory';
import {capture,drivers} from '../../src/contracts/configurations';
import {originPlaneFrame} from '../../src/contracts/sketchWorkplane';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import {historySnapshot} from '../../src/web/fusion/HistorySnapshot';
import {validateCadDocument} from '../../src/contracts/document';
import {box,evidence,fixture,near,source} from './reference-fixture';

const stock={id:'feature.box' as const,payload:{sizeX:60,sizeY:40,sizeZ:10}};
const edit=(f:ReturnType<typeof fixture>,payload:HistoryChange)=>
  commitPartEdit(f.app,f.doc(),{id:'feature.history',payload});

const mixed=fixture();
try{
  await mixed.run(stock);
  await mixed.run(source(box(10,8,50)));
  await mixed.build(27200);
  const featureId=mixed.doc().features[1].id;
  const complete=mixed.save();
  assert.ok(await edit(mixed,{op:'suppress',featureId}));
  await mixed.build(24000);
  evidence('mixed-disabled',mixed.save());
  assert.ok(await edit(mixed,{op:'restore',featureId}));
  await mixed.build(27200);
  assert.equal(mixed.save(),complete);
  const model=new OpenCascadePartRenderAdapter(mixed.core).getRenderModel(mixed.doc())!;
  const sketchId=await mixed.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  const mode='sketch.project',outlines=projectSketch(mode,model,originPlaneFrame('XY'));
  const projection={owner:featureId,option:false,subset:false,analytic:true,box:projectionBox(outlines)};
  await mixed.run({id:'sketch.shape',payload:{mode,sketchId,points:[],outlines,projection,construction:true}});
  const top=facesOf(model).find(f=>f.mesh===model.meshes[1].meshId&&f.frame.normal[2]>.99)!;
  const paths=surfacePaths('sketch.isoCurve',[top],originPlaneFrame('XY'),undefined,.25);
  await mixed.run({id:'feature.construction',payload:{op:'create',tool:'chain',values:[paths[0].map(xyz).join('; ')],
    name:'Изолиния',link:{sketchId,mode:'sketch.isoCurve',ratio:.25,v:false,face:faceKey(model,top),
      owner:featureId,branch:branchKey(paths,paths[0]),branches:1}}});
  const sketches=structuredClone(mixed.doc().sketches);
  assert.ok(await edit(mixed,{op:'rename',name:'Упор',featureId}));
  assert.deepEqual(mixed.doc().sketches,sketches);
  const linked=mixed.save();
  const early=historySnapshot(mixed.doc(),1);
  validateCadDocument(early);
  assert.equal(early.constructions![0].link,undefined);
  assert.deepEqual(early.constructions![0].values,mixed.doc().constructions![0].values);
  const prefix=fixture(early);
  try{await prefix.build(24000);}finally{prefix.app.dispose();}
  assert.deepEqual(historySnapshot(mixed.doc(),2),mixed.doc());
  assert.equal(mixed.save(),linked);
  await assert.rejects(edit(mixed,{op:'suppress',featureId}),/проекция/);
  await assert.rejects(commitPartEdit(mixed.app,mixed.doc(),{id:'feature.remove',payload:{ids:[featureId]}}),/проекция/);
  assert.equal(mixed.save(),linked);
  evidence('linked',linked);
  console.log('PASS history: ASA 3D source, parametric base, suppress, restore, rename and linked projection guards');
}finally{mixed.app.dispose();}

// An isolated preview needs the same projection refresh as the live command.
// Using the old projected outline would silently leave a 60 mm upper plate.
const plate=fixture(),worker=fixture();
try{
  const {run,doc,build,core,save}=plate;
  await run(stock);await build(24000);
  const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  const mode='sketch.project',outlines=projectSketch(mode,model,originPlaneFrame('XY'));
  const featureId=doc().features[0].id;
  const projection={owner:featureId,option:false,subset:false,analytic:true,box:projectionBox(outlines)};
  await run({id:'sketch.shape',payload:{sketchId,mode,projection,outlines,construction:false,points:[]}});
  await run({id:'feature.extrude',payload:{sketchId,distance:20}});
  await build(48000);
  const before=save();
  const payload={featureId,values:{'profile.width':40}};
  const draft=await operationPreview(doc(),payload,worker.runtime);
  assert.ok((await worker.runtime.recompute(draft)).ok);
  near(worker.core.getLastAnalysis()!.volume,32000);
  assert.deepEqual(draft.sketches[1].projections![0].box,[-20,-20,20,20]);
  await assert.rejects(operationPreview(doc(),{featureId,values:{'profile.width':-1}},worker.runtime));
  assert.equal(save(),before);
  await run({id:'feature.editParameter',payload});
  await build(32000);
  assert.deepEqual(doc(),draft);
  assert.ok((await plate.app.undo()).ok);
  assert.equal(save(),before);
  console.log('PASS history: linked extrusion 60→40, preview and commit 32000 mm³, rejected input and undo');
}finally{plate.app.dispose();worker.app.dispose();}

// Batch deletion must use the same guards as the per-step history dialog.
const configured=fixture();
try{
  const {run,doc,app,save,build}=configured;
  await run(stock);
  const p={height:10,x:35,y:0,wall:1,angle:0};
  await run({id:'feature.primitive',payload:{...p,kind:'box',cut:false,width:20,length:20}});
  await run({id:'feature.primitive',payload:{...p,kind:'cylinder',cut:true,width:4,length:4}});
  const [base,boss,hole]=doc().features.map(f=>f.id);
  await run(source({...box(6,5,50),planeSupport:boss}));
  const objects=doc().features[3].id;
  await build(28200-40*Math.PI);
  const table={rows:[capture(drivers(doc()),'Исполнение 1')],rules:[]};
  const activate={id:'feature.configure' as const,payload:{table,activate:0}};
  await run(activate);
  const before=save();
  for(const id of [hole,objects]){
    assert.match(historyBlocker(doc(),id,'remove')!,/конфигураций/);
    await assert.rejects(commitPartEdit(app,doc(),{id:'feature.remove',payload:{ids:[id]}}),/конфигураций/);
    assert.equal(save(),before);
  }
  await app.replaceDocument(parseCadDocument(before));
  await run(activate);
  await build(28200-40*Math.PI);
  const rule={from:'f:'+base+':distance',to:'f:'+boss+':distance',operator:'>' as const,
    threshold:5,value:12,enabled:false};
  await run({id:'feature.configure',payload:{table:{rows:[],rules:[rule]}}});
  const rules=save();
  const all={id:'feature.remove' as const,payload:{ids:[boss,hole,objects]}};
  await assert.rejects(commitPartEdit(app,doc(),all),/конфигураций/);
  assert.equal(save(),rules);
  await run({id:'feature.configure',payload:{table:{rows:[],rules:[]}}});
  const linked=save();
  await assert.rejects(commitPartEdit(app,doc(),{id:'feature.remove',payload:{ids:[boss,hole]}}),/фигуры ASA 3D/);
  assert.equal(save(),linked);
  assert.ok(await commitPartEdit(app,doc(),all));
  await build(24000);
  assert.ok((await app.undo()).ok);
  assert.equal(save(),linked);
  console.log('PASS history: retained configuration columns and rules, ASA 3D workplane and safe batch removal');
}finally{configured.app.dispose();}
