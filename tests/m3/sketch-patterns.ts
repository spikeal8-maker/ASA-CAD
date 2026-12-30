import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId,type CadSketchEntityId as Id} from '../../src';
import {operationFields} from '../../src/contracts/operationFields';
import {projectedCurves} from '../../src/application/ProjectedCurves';
import {projectSketch} from '../../src/application/SketchProjection';
import {projectionBox} from '../../src/application/ProjectionRefresh';
import {originPlaneFrame} from '../../src/contracts/sketchWorkplane';
import {OpenCascadePartRenderAdapter} from '../../src/runtime/OpenCascadePartRenderAdapter';
import type {ChangeInput} from '../../src/contracts/sketchChanges';
import type {PatternMode} from '../../src/contracts/sketchPatterns';
import {box,fixture,near,source} from './reference-fixture';
import {historySnapshot} from '../../src/web/fusion/HistorySnapshot';
import {patternPlate,plateVolume} from './sketch-pattern-sample';

type Test=ReturnType<typeof fixture>;
const circle='sketch.patternCircle',grid='sketch.patternGrid';
const line=(cols:number,dx:number,rows=1,dy=7)=>({cols,rows,dx,dy});
function change(t:Test,mode:PatternMode,ids:Id[],values:Record<string,number>,patternId?:string,
  op?:ChangeInput['patternAction'],anchor:[number,number]=[0,0]){
  const sketchId=t.doc().sketches.at(-1)!.id;
  return {id:'sketch.change',payload:{mode,entityIds:ids,sketchId,values,copy:true,picks:[],anchor,patternId,
    patternAction:op??(patternId?'edit':undefined)}} as const;
}
async function blocked(t:Test,c:Parameters<Test['run']>[0]){
  const before=t.save(),r=await t.app.execute(c);
  assert.equal(r.ok,false,'must reject '+c.id);
  assert.equal(t.save(),before,'failure must be atomic');
}

for(const mode of [circle,grid] as const){
  const t=fixture(await patternPlate());
  const {app,doc,save,run,build}=t;
  const sketch=()=>doc().sketches[1];
  try{
    await build(plateVolume(1,3));
    const sid=sketch().id,s=sketch().entities[0].id;
    const ring=mode===circle;
    await run(change(t,mode,[s],ring?{count:4,angle:360}:line(2,7)));
    await build(plateVolume(ring?4:2,3));
    const initial=structuredClone(sketch().patterns![0]);
    const feature=doc().features.at(-1)!;
    assert.equal(operationFields(feature,doc()).filter(f=>!!f.circle).length,3);
    await app.replaceDocument(parseCadDocument(save()));
    assert.deepEqual(sketch().patterns![0],initial);
    await run(change(t,mode,[s],ring?{count:3,angle:180}:line(3,8),initial.id));
    await build(plateVolume(3,3));
    const copies=sketch().patterns![0].copies;
    assert.equal(copies[0],initial.copies[0]);
    assert.equal(sketch().patterns![0].id,initial.id);
    await run({id:'feature.editParameter',payload:{featureId:feature.id,values:{'profile.diameter':4}}});
    await build(plateVolume(3,4));
    const driver=doc().dimensions.at(-1)!;
    await app.replaceDocument(parseCadDocument(save()));
    await run({id:'part.dimension.setValue',payload:{dimensionId:driver.id,value:3.5}});
    await build(plateVolume(3,3.5));
    // Inspect the original hole, return to the last step and edit the
    // earlier cut. The pin pattern and its support must survive the change.
    const snapshot=save();
    const prefix=fixture(historySnapshot(doc(),2));
    try{await prefix.build(plateVolume(0,0));}finally{prefix.app.dispose();}
    assert.equal(save(),snapshot);
    const featureId=doc().features[1].id;
    await run({id:'feature.editParameter',payload:{featureId,values:{'profile.diameter':36}}});
    await build(plateVolume(3,3.5)+10*Math.PI*(19**2-18**2));
    await app.replaceDocument(parseCadDocument(save()));
    assert.deepEqual(sketch().patterns![0].copies,copies);
    await run({id:'feature.editParameter',payload:{featureId,values:{'profile.diameter':38}}});
    await build(plateVolume(3,3.5));
    const copiesAfter=sketch().entities.filter(e=>e.id!==s);
    assert.deepEqual(copiesAfter.map(e=>e.id),copies);
    for(const [i,e] of copiesAfter.entries()){
      assert.equal(e.type,'circle');
      if(e.type!=='circle')throw Error('circle');
      near(e.data.diameter,3.5);
      near(e.data.center[0],ring?-16:24+i*8);
      near(e.data.center[1],ring&&i?-16:16);
    }
    await blocked(t,{id:'sketch.entity.delete',payload:{sketchId:sid,entityId:s}});
    await blocked(t,{id:'sketch.entity.delete',payload:{sketchId:sid,entityId:copies[0]}});
    await blocked(t,{id:'dimension.diameter',payload:{sketchId:sid,entityId:copies[0],value:8,name:'bad'}});
    await run(change(t,mode,[],{},initial.id,'detach'));
    assert.equal(sketch().patterns,undefined);
    await build(plateVolume(3,3.5));
    await app.undo();
    assert.deepEqual(sketch().patterns?.[0].copies,copies);
    await run(change(t,mode,[],{},initial.id,'delete'));
    await build(plateVolume(1,3.5));
    console.log('PASS',mode,'OCC plate Ø38, count and step, Ø3→4→3.5, identity, detach, undo, delete');
  }finally{app.dispose();}
}

{
  const t=fixture(),{doc,run,build,app,save}=t;
  try{
    await run(source(box(80)));
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const id=await run({id:'sketch.circle',payload:{sketchId,center:[-20,-8],diameter:4}}) as Id;
    const sketch=()=>doc().sketches[0];
    await run(change(t,grid,[id],line(2,10,2,12)));
    const first=structuredClone(sketch().patterns![0]);
    await run(change(t,grid,[id],line(3,10,2,12),first.id));
    const adjusted=sketch().patterns![0];
    assert.deepEqual([adjusted.copies[0],adjusted.copies[2],adjusted.copies[3]],first.copies);
    await run(change(t,grid,[adjusted.copies[1]],line(2,10)));
    const child=sketch().patterns![1];
    await blocked(t,change(t,grid,[id],line(2,10),first.id));
    await blocked(t,change(t,grid,[child.copies[0]],line(3,10,2,12),first.id));
    await blocked(t,change(t,grid,[id],line(501,10,1,1)));
    const malformed=JSON.parse(save());
    malformed.sketches[0].patterns[0].sources=[child.copies[0]];
    assert.throws(()=>parseCadDocument(JSON.stringify(malformed)),/Цикл/);
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    await build(32000-7*Math.PI*40);
    await run(change(t,grid,[id],line(3,12,2,10),first.id));
    await app.replaceDocument(parseCadDocument(save()));
    await build(32000-7*Math.PI*40);
    const copy=sketch().entities.find(e=>e.id===child.copies[0]);
    assert.ok(copy?.type==='circle');assert.deepEqual(copy.data.center,[14,-8]);
    console.log('PASS nested grid, preserved row identity, cycle and orphan rejection, seven OCC through holes');
  }finally{app.dispose();}
}

// Projection outputs may drive patterns. Replacing the whole body or filling a
// bore must never transfer the array to a geometrically similar edge.
for(const bore of [false,true]){
  const t=fixture(),{doc,run,build,core,app,save}=t;
  const tube=(wall:number):ReturnType<typeof box>=>({...box(40,12),
    shape:{...box(40,12).shape,kind:wall?'tube':'cylinder',wall:wall||2}});
  const sketch=()=>doc().sketches[0];
  try{
    await run(source(bore?tube(14):box()));
    await build(bore?12*364*Math.PI:24000);
    const model=new OpenCascadePartRenderAdapter(core).getRenderModel(doc())!;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const xy=originPlaneFrame('XY'),mode='sketch.project',outlines=projectSketch(mode,model,xy);
    const input={sketchId,mode,points:[],outlines,construction:bore} as const;
    const inner=projectedCurves(input,model,xy,-1).filter(e=>e.type==='circle'&&Math.abs(e.data.diameter-12)<1e-6);
    const projection={owner:doc().features[0].id,option:false,analytic:true,subset:bore,box:projectionBox(outlines),
      ...(bore&&{mesh:model.meshes[0].meshId})};
    await run({id:'sketch.shape',payload:{...input,projection,...(bore&&{projectedCurves:inner})}});
    const ids=sketch().entities.map(e=>e.id);
    assert.equal(ids.length,bore?1:4);
    await run(change(t,grid,ids,line(2,120)));
    if(!bore){
      await run({id:'feature.extrude',payload:{sketchId,distance:20}});
      await build(96000);
    }
    const before=sketch().patterns![0];
    await app.replaceDocument(parseCadDocument(save()));
    await run(source(bore?tube(12):box(80,12)));
    await build(bore?12*336*Math.PI:128000);
    assert.deepEqual(sketch().patterns![0],before);
    if(bore)for(const e of sketch().entities){
      assert.ok(e.type==='circle');
      near(e.data.diameter,16);
    }
    await app.replaceDocument(parseCadDocument(save()));
    await blocked(t,source(bore?tube(0):{...box(80,12,100),id:'unrelated'}));
    console.log('PASS projected pattern, save/reopen, stable IDs, rejected',bore?'bore substitution':'body substitution');
  }finally{app.dispose();}
}
