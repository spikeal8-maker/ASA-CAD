import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {rectangleDimensions,centeredRectangle} from '../../src/contracts/rectangleCommands';
import {operationFields} from '../../src/contracts/operationFields';
import {derivedValues} from '../../src/web/history/derivedValues';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {fixture,near} from './reference-fixture';
import {checkSolvedProfiles} from '../../src/application/commands/SolvedProfileNesting';

const t=fixture();
const {app,save,run,doc,build}=t;
try{
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  await run(centeredRectangle(sketchId,60,40));
  for(const dim of rectangleDimensions(sketchId,doc().sketches[0].entities.map(e=>e.id),60,40))await run(dim);
  await run({id:'sketch.circle',payload:{sketchId,center:[22,0],diameter:6}});
  const entityId=doc().sketches[0].entities.at(-1)!.id;
  await run({id:'dimension.radius',payload:{sketchId,entityId,value:3}});
  await run({id:'sketch.finish',payload:{sketchId}});
  await run({id:'feature.extrude',payload:{sketchId,distance:10}});
  await build(24000-90*Math.PI);
  const fields=()=>operationFields(doc().features[0],doc());
  const width=fields().find(f=>f.value===60)!;
  const length=fields().find(f=>f.value===40)!;
  const diameter=fields().find(f=>f.circle&&f.coordinate===undefined)!;
  const x=fields().find(f=>f.coordinate===0)!;
  const commit=(values:Record<string,number>)=>commitPartEdit(app,doc(),{
    id:'feature.editParameter',payload:{featureId:doc().features[0].id,values},
  });
  const first=save();
  const unsolved=structuredClone(doc());
  unsolved.dimensions.find(d=>d.id===width.dimension)!.value=20;
  assert.throws(()=>checkSolvedProfiles(doc(),unsolved,doc().sketches),/решатель/);
  await assert.rejects(commit({[width.key]:20}),/вложенность/);
  const command={id:'part.dimension.setValue' as const,payload:{dimensionId:width.dimension!,value:20}};
  assert.equal((await app.execute(command)).ok,false);
  assert.equal(save(),first);
  near(app.getModelVolume()!,24000-90*Math.PI);

  const formulas=[
    {id:width.dimension!,name:'W',expression:''},
    {id:length.dimension!,name:'L',expression:'W/2'},
    {id:diameter.dimension!,name:'R',expression:'W/20'},
  ];
  await run({id:'part.dimension.setValue',payload:{dimensionId:length.dimension!,value:30,formulas}});
  await build(18000-90*Math.PI);
  const before=save();
  const values=derivedValues(doc(),fields(),key=>key===width.key?80:NaN);
  assert.equal(values.get(length.key),40);
  assert.equal(values.get(diameter.key),8);
  assert.throws(()=>derivedValues(doc(),fields(),()=>NaN));
  assert.equal(save(),before);
  // 34 lies outside the old 60 mm profile, but inside the new solved width.
  assert.ok(await commit({[width.key]:80,[x.key]:34}));
  near(app.getModelVolume()!,32000-160*Math.PI);
  await app.replaceDocument(parseCadDocument(save()));
  await build(32000-160*Math.PI);
  const last=save();
  await assert.rejects(commit({[width.key]:60}),/вложенность/);
  assert.equal(save(),last);
  near(app.getModelVolume()!,32000-160*Math.PI);
  // A diameter input must also be converted back to its radius for dependent sizes.
  const reverse=[
    {id:width.dimension!,name:'W',expression:''},
    {id:length.dimension!,name:'L',expression:'R*10'},
    {id:diameter.dimension!,name:'R',expression:''},
  ];
  await run({id:'part.dimension.setValue',payload:{dimensionId:length.dimension!,value:40,formulas:reverse}});
  const output=derivedValues(doc(),fields(),key=>key===diameter.key?6:80);
  assert.equal(output.get(length.key),30);
  console.log('PASS solved nesting, simultaneous width / centre edit, formulas, radius ↔ diameter in preview and on reopen');
}finally{app.dispose();}

const triangle=fixture();
try{
  const {app,save,run,doc,build}=triangle;
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  const vertices=[[0,0],[20,0],[20,10]] as const;
  for(const [i,from] of vertices.entries())await run({id:'sketch.line',payload:{sketchId,from,to:vertices[(i+1)%3]}});
  const edges=doc().sketches[0].entities.map(e=>e.id);
  for(const [i,entityId] of edges.entries()){
    await run({id:'constraint.coincident',payload:{sketchId,a:{entityId,point:'b'},b:{entityId:edges[(i+1)%3],point:'a'}}});
  }
  await run({id:'constraint.horizontal',payload:{sketchId,entityId:edges[0]}});
  for(const [i,value] of [20,10].entries())await run({id:'dimension.linear',payload:{sketchId,entityIds:[edges[i]],value}});
  await run({id:'dimension.angular',payload:{sketchId,aEntityId:edges[0],bEntityId:edges[1],value:90}});
  await run({id:'sketch.finish',payload:{sketchId}});
  await run({id:'feature.extrude',payload:{sketchId,distance:10}});
  await build(1000);
  const featureId=doc().features[0].id;
  const angle=operationFields(doc().features[0],doc()).find(f=>f.angle)!;
  const commit=(a:number)=>commitPartEdit(app,doc(),{id:'feature.editParameter',payload:{featureId,values:{[angle.key]:a}}});
  await commit(60);
  near(app.getModelVolume()!,500*Math.sqrt(3));
  await app.replaceDocument(parseCadDocument(save()));
  await build(500*Math.sqrt(3));
  const before=save();
  await assert.rejects(commit(180));
  assert.equal(save(),before);
  console.log('PASS angular sketch dimension 90° → 60°, OCC volume, reopen and rejected 180°');
}finally{triangle.app.dispose();}

const plate=fixture();
try{
  const {app,save,run,doc,build}=plate;
  await run({id:'feature.primitive',payload:{kind:'box',cut:false,width:10,length:10,x:80,y:0,height:10,wall:1,angle:0}});
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  await run(centeredRectangle(sketchId,60,40));
  for(const dim of rectangleDimensions(sketchId,doc().sketches[1].entities.map(e=>e.id),60,40))await run(dim);
  await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:6}});
  const entityIds=[doc().sketches[1].entities.at(-1)!.id];
  await run({id:'sketch.change',payload:{sketchId,mode:'sketch.patternGrid',entityIds,copy:true,
    anchor:[0,0],picks:[],values:{cols:2,rows:1,dx:18,dy:0}}});
  await run({id:'sketch.finish',payload:{sketchId}});
  await run({id:'feature.extrude',payload:{sketchId,distance:10}});
  await build(25000-180*Math.PI);
  const featureId=doc().features[1].id;
  const fields=operationFields(doc().features[1],doc());
  const dimensionId=fields.find(f=>f.value===60)!.dimension!;
  const count=fields.find(f=>f.key.endsWith('.cols'))!;
  const before=save();
  await assert.rejects(commitPartEdit(app,doc(),{id:'feature.editParameter',
    payload:{featureId,values:{[count.key]:3}}}),/вложенность/);
  assert.equal(save(),before);
  await run({id:'feature.history',payload:{op:'suppress',featureId}});
  await build(1000);
  const hidden=save();
  await assert.rejects(commitPartEdit(app,doc(),{id:'part.dimension.setValue',payload:{dimensionId,value:20}}),/вложенность/);
  assert.equal(save(),hidden);
  await run({id:'feature.history',payload:{op:'restore',featureId}});
  await build(25000-180*Math.PI);
  console.log('PASS new pattern copies and suppressed profiles keep their hole roles');
}finally{plate.app.dispose();}
