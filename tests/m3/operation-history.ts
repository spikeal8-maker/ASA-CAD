import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {operationFields} from '../../src/contracts/operationFields';
import {drivers,designTable} from '../../src/contracts/configurations';
import {fixture,near,box,source} from './reference-fixture';
import {patternPlate,plateVolume} from './sketch-pattern-sample';
import './operation-dependencies';

type Test=ReturnType<typeof fixture>;
const fields=(t:Test)=>operationFields(t.doc().features.at(-1)!,t.doc());
const edit=(t:Test,values:Record<string,number>)=>commitPartEdit(t.app,t.doc(),{
  id:'feature.editParameter',payload:{featureId:t.doc().features.at(-1)!.id,values},
});
async function blocked(t:Test,values:Record<string,number>){
  const before=t.save(),volume=t.app.getModelVolume()!;
  await assert.rejects(edit(t,values));
  assert.equal(t.save(),before);
  near(t.app.getModelVolume()!,volume);
}

{
  const t=fixture();
  const {app,save,doc,run,build,core}=t;
  try{
    await run({id:'feature.box',payload:{sizeX:60,sizeY:40,sizeZ:10}});
    await build(24000);
    const before=save();
    assert.ok(await edit(t,{'profile.width':80,'profile.height':24,direction:-1,distance:11,backDistance:2,slopeU:.5}));
    near(app.getModelVolume()!,80*24*13);
    const b=core.getLastAnalysis()!.bounds;
    near(b.maxZ,2);near(b.minZ,-11);near(b.maxX-b.minX,86.5);
    const after=save();
    assert.ok((await app.undo()).ok);
    assert.equal(save(),before);
    assert.ok((await app.redo()).ok);
    assert.equal(save(),after);
    await build(80*24*13);
    await blocked(t,{direction:0});
    await blocked(t,{direction:2});
    await blocked(t,{slopeV:120});
    assert.ok(await edit(t,{direction:0,backDistance:0,slopeU:0,distance:8}));
    near(core.getLastAnalysis()!.bounds.maxZ,4);
    near(core.getLastAnalysis()!.bounds.minZ,-4);
    const [x,y]=doc().dimensions;
    const formulas=[{id:x.id,name:'Ширина',expression:''},{id:y.id,name:'Длина',expression:'Ширина / 2'}];
    await run({id:'part.dimension.setValue',payload:{dimensionId:y.id,value:40,formulas}});
    await build(80*40*8);
    await app.replaceDocument(parseCadDocument(save()));
    await build(80*40*8);
    assert.equal(fields(t).find(f=>f.key==='profile.height')?.formula,'Ширина / 2');
    await blocked(t,{'profile.height':17});
    assert.ok(await edit(t,{'profile.width':50}));
    near(app.getModelVolume()!,50*25*8);
    assert.deepEqual(doc().dimensions.map(d=>d.id),[x.id,y.id]);
    // A row saved by the previous release has only the extrusion distance.
    const key='f:'+doc().features[0].id+':distance';
    const table={rows:[{name:'Вариант',values:{[key]:6}}],rules:[]};
    assert.deepEqual(drivers(doc()).map(d=>d.id),[key]);
    await run({id:'feature.configure',payload:{table}});
    await app.replaceDocument(parseCadDocument(save()));
    assert.deepEqual(designTable(doc()),table);
    await run({id:'feature.configure',payload:{table:designTable(doc()),activate:0}});
    await build(50*25*6);
    assert.deepEqual(designTable(doc()),table);
    console.log('PASS rectangle, direction, second side, slope, undo, formula protection and propagation on reopen');
  }finally{app.dispose();}
}

for(const mode of ['sketch.patternCircle','sketch.patternGrid'] as const){
  const t=fixture(await patternPlate());
  const {app,doc,save,run,build}=t;
  const sketch=()=>doc().sketches[1],pattern=()=>sketch().patterns![0];
  const ring=mode==='sketch.patternCircle';
  try{
    await build(plateVolume(1,3));
    await run({id:'sketch.change',payload:{sketchId:sketch().id,mode,copy:true,picks:[],anchor:[0,0],
      entityIds:[sketch().entities[0].id],values:ring?{count:4,angle:360}:{cols:2,rows:1,dx:7,dy:0}}});
    await build(plateVolume(ring?4:2,3));
    const key='pattern.'+pattern().id+'.',first=pattern().copies[0];
    const count=key+(ring?'count':'cols');
    assert.equal(fields(t).find(f=>f.key===count)?.unit,'count');
    const before=save();
    assert.ok(await edit(t,{[count]:3,[key+(ring?'angle':'dx')]:ring?-180:8,'profile.diameter':4}));
    near(app.getModelVolume()!,plateVolume(3,4));
    assert.equal(pattern().copies[0],first);
    const after=save();
    assert.ok((await app.undo()).ok);
    assert.equal(save(),before);
    assert.ok((await app.redo()).ok);
    assert.equal(save(),after);
    await app.replaceDocument(parseCadDocument(after));
    await build(plateVolume(3,4));
    await blocked(t,{[count]:2.5});
    await blocked(t,{[count]:101});
    await blocked(t,{[key+(ring?'angle':'dx')]:0});
    await blocked(t,{[key+(ring?'angle':'dx')]:1});
    assert.ok(await edit(t,{[count]:2,[key+(ring?'centerX':'dx')]:ring?1:6}));
    near(app.getModelVolume()!,plateVolume(2,4));
    assert.equal(pattern().copies[0],first);
    const copy=sketch().entities.find(e=>e.id===first)!;
    assert.ok(copy.type==='circle');
    near(copy.data.center[0],ring?-14:22);
    console.log('PASS',mode,'OCC count, step / span, common diameter, anchor, ID retention and rejected collisions');
  }finally{app.dispose();}
}

{
  const t=fixture();
  const {run,app,save,build,pick,area}=t;
  try{
    await run(source(box(40,40)));
    await build(64000);
    const selected={...pick([6,5,40],'face'),semanticRole:'direct-split'};
    const result=await app.executeReferenced([selected],references=>({
      id:'feature.editFaces',payload:{operation:'split',references,axis:0,offset:5},
    }));
    assert.ok(result.ok,result.error?.message);
    await build(64000);
    near(area([12,0,40]),600);
    assert.ok(await edit(t,{axis:1,offset:-2}));
    near(area([0,12,40]),880);
    await blocked(t,{axis:4});
    await blocked(t,{offset:100});
    await app.replaceDocument(parseCadDocument(save()));
    await build(64000);
    near(area([0,12,40]),880);
    assert.ok(await edit(t,{offset:0}));
    near(area([0,12,40]),800);
    console.log('PASS split axis and offset, failed rebuild rolls back, reopen, zero offset');
  }finally{app.dispose();}
}

{
  const t=fixture();
  const {run,app,save,build,core}=t;
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[0,5],width:10,height:5}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.revolve',payload:{sketchId,angle:360,axis:'horizontal'}});
    await build(750*Math.PI);
    assert.ok(await edit(t,{angle:180,direction:-1}));
    near(app.getModelVolume()!,375*Math.PI);
    near(core.getLastAnalysis()!.bounds.minZ,-10);
    await app.replaceDocument(parseCadDocument(save()));
    await build(375*Math.PI);
    assert.ok(await edit(t,{direction:1,'profile.width':14}));
    near(core.getLastAnalysis()!.bounds.maxZ,10);
    near(app.getModelVolume()!,525*Math.PI);
    await blocked(t,{angle:361});
    assert.ok(await edit(t,{axis:2,angle:360}));
    near(app.getModelVolume()!,350*Math.PI);
    await app.replaceDocument(parseCadDocument(save()));
    await build(350*Math.PI);
    const line=t.doc().sketches[0].entities[0].id;
    assert.deepEqual(t.doc().features[0].parameters.axis,{entityId:line});
    assert.ok(await edit(t,{axis:0}));
    near(app.getModelVolume()!,1050*Math.PI);
    console.log('PASS reverse revolve, angle, driving size on a free rectangle and axis by line ID on reopen');
  }finally{app.dispose();}
}
