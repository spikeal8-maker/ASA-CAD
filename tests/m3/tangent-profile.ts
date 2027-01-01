import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseCadDocument,type CadPartDocument,type CadPoint2 as P} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {filletParents,previewRound,roundRelations} from '../../src/application/commands/StretchRoundProfile';
import {fixture,near} from './reference-fixture';
import {tangentCap,tangentVolume,shoulderVolume} from './tangent-profile-sample';
import {cases} from './tangent-profile-cases';

type Test=ReturnType<typeof fixture>;
export async function change(t:Test,index:number,radius:number,center?:P){
  const part=t.doc(),s=part.sketches[0],arc=s.entities[index];
  assert.ok(arc.type==='arc');
  const [x,y]=center??arc.data.center;
  return commitPartEdit(t.app,part,{id:'sketch.change',payload:{
    sketchId:s.id,entityIds:[arc.id],mode:'sketch.stretch',copy:false,picks:[],
    anchor:arc.data.center,values:{x,y,radius},
  }});
}
const save=(name:string,text:string)=>{
  const dir=process.env.TANGENT_OUT;
  if(dir)writeFileSync(join(dir,'tangent-'+name+'.asa-cad.json'),text);
};
const signature=(p:CadPartDocument)=>[
  p.features.map(f=>f.id),p.sketches.map(s=>[s.id,...s.entities.map(e=>e.id)]),
  p.dimensions.map(d=>d.id),p.constraints.map(c=>c.id),
];
async function cap(){
  const initial=await tangentCap();
  const t=fixture(initial);
  try{
    const before=t.save();
    save('cap',before);
    const s=t.doc().sketches[0],top=s.entities[0];
    assert.ok(top.type==='arc');
    const links=signature(t.doc());
    const state=roundRelations(t.doc(),s,top);
    assert.ok(state.canMove&&state.canSize&&!state.followsCenter);
    const preview=previewRound(s,top,[2,1],15,undefined,t.doc());
    assert.equal(t.save(),before);
    assert.ok(await change(t,0,15,[2,1]));
    await t.build(tangentVolume(15));
    assert.deepEqual(t.doc().sketches[0].entities,preview);
    assert.deepEqual(t.doc().dimensions.map(d=>d.value),[15,4,4]);
    const [main,left,right,base,hole]=preview;
    assert.ok(main.type==='arc'&&left.type==='arc'&&right.type==='arc'&&base.type==='line');
    assert.deepEqual(hole,initial.sketches[0].entities[4]);
    for(const [side,sign] of [[left,-1],[right,1]] as const){
      const [x,y]=side.data.center;
      near(x,2+11*sign);near(y,1);
      const point=sign===1?base.data.to:base.data.from;
      near(point[0],x);near(point[1],y-4);
    }
    const after=t.save();
    save('edited',after);
    assert.deepEqual(signature(t.doc()),links);
    assert.ok((await t.app.undo()).ok);assert.equal(t.save(),before);
    await assert.rejects(change(t,0,3),/разворачивает/);
    await assert.rejects(change(t,0,15,[50,0]),/вложенность/);
    assert.equal(t.save(),before);
    assert.ok((await t.app.redo()).ok);assert.equal(t.save(),after);
    const loaded=fixture(parseCadDocument(after));
    try{
      await loaded.build(tangentVolume(15));
      assert.ok(await change(loaded,0,16,[1,-1]));
      await loaded.build(tangentVolume(16));
      assert.deepEqual(signature(loaded.doc()),links);
      assert.ok(await change(loaded,0,12,[0,0]));
      await loaded.build(tangentVolume(12));
      const sketch=loaded.doc().sketches[0],shoulder=sketch.entities[1];
      assert.ok(shoulder.type==='arc'&&filletParents(sketch,shoulder));
      assert.ok(roundRelations(loaded.doc(),sketch,shoulder).followsCenter);
      assert.ok(await change(loaded,1,3));
      await loaded.build(shoulderVolume(12));
      const [c,l,,base]=loaded.doc().sketches[0].entities;
      assert.ok(l.type==='arc'&&c.type==='arc'&&base.type==='line');
      near(l.data.radius,3);near(l.data.center[1],-1);
      near(Math.hypot(...l.data.center),9);near(base.data.from[0],l.data.center[0]);
      near(c.data.radius,12);
      assert.deepEqual(signature(loaded.doc()),links);
    }finally{loaded.app.dispose();}
  }finally{t.app.dispose();}
}
async function dimensions(){
  const t=fixture(await tangentCap());
  try{
    const part=t.doc(),featureId=part.features[0].id,dimensionId=part.dimensions[0].id;
    const set=(value:number)=>commitPartEdit(t.app,t.doc(),{
      id:'part.dimension.setValue',payload:{dimensionId,value},
    });
    const parameter=(r:number)=>commitPartEdit(t.app,t.doc(),{id:'feature.editParameter',
      payload:{featureId,values:{['dimension.'+dimensionId]:r}}});
    assert.ok(await parameter(13));
    await t.build(tangentVolume(13));
    const previous=t.save();
    await assert.rejects(set(3),/разворачивает/);
    assert.equal(t.save(),previous);
    assert.ok(await set(14));
    await t.build(tangentVolume(14));
    assert.ok(await commitPartEdit(t.app,t.doc(),{id:'part.dimension.setValue',payload:{dimensionId,value:16,
      formulas:[{id:dimensionId,name:'R',expression:'8 * 2'}]}}));
    await t.build(tangentVolume(16));
    const locked=t.save();
    await assert.rejects(change(t,0,18),/формул/);
    assert.equal(t.save(),locked);
    const loaded=fixture(parseCadDocument(locked));
    try{await loaded.build(tangentVolume(16));}finally{loaded.app.dispose();}
  }finally{t.app.dispose();}
}
async function beforeExtrusion(){
  const t=fixture({...await tangentCap(),features:[]});
  try{
    const sketchId=t.doc().sketches[0].id,dimensionId=t.doc().dimensions[0].id;
    const set=(value:number)=>commitPartEdit(t.app,t.doc(),{
      id:'part.dimension.setValue',payload:{dimensionId,value},
    });
    const before=t.save();
    await assert.rejects(set(3),/разворачивает/);
    assert.equal(t.save(),before);
    assert.ok(await set(15));
    const [main,left,right]=t.doc().sketches[0].entities;
    assert.ok(main.type==='arc'&&left.type==='arc'&&right.type==='arc');
    near(main.data.radius,15);near(left.data.center[0],-11);near(right.data.center[0],11);
    const loaded=fixture(parseCadDocument(t.save()));
    try{
      await loaded.run({id:'feature.extrude',payload:{sketchId,distance:8}});
      await loaded.build(tangentVolume(15));
    }finally{loaded.app.dispose();}
  }finally{t.app.dispose();}
}
async function firstRadius(extruded:boolean){
  const model=await tangentCap();
  const sketch=model.sketches[0];
  model.dimensions.shift();sketch.dimensionIds.shift();
  if(!extruded)model.features=[];
  const t=fixture(model);
  try{
    const sketchId=sketch.id,entityId=sketch.entities[0].id;
    const add=(value:number)=>t.app.execute({id:'dimension.radius',payload:{sketchId,entityId,value}});
    const before=t.save();
    assert.equal((await add(3)).ok,false);
    assert.equal(t.save(),before);
    assert.ok((await add(15)).ok);
    const [main,left,right]=t.doc().sketches[0].entities;
    assert.ok(main.type==='arc'&&left.type==='arc'&&right.type==='arc');
    near(main.data.radius,15);near(left.data.center[0],-11);near(right.data.center[0],11);
    const saved=t.save();
    const duplicate=await add(15);
    assert.equal(duplicate.ok,false);
    assert.match(duplicate.error?.message??'',/существующий радиус/);
    assert.equal(t.save(),saved);
    assert.equal((await add(16)).ok,false);
    assert.equal(t.save(),saved);
    assert.ok((await t.app.undo()).ok);assert.equal(t.save(),before);
    assert.ok((await t.app.redo()).ok);assert.equal(t.save(),saved);
    if(!extruded)await t.run({id:'feature.extrude',payload:{sketchId,distance:8}});
    await t.build(tangentVolume(15));
  }finally{t.app.dispose();}
}
await firstRadius(false);
await firstRadius(true);
await beforeExtrusion();
await cap();
await dimensions();
await cases(change);
console.log('PASS tangent cap: preview, driver and donor radii, translation, undo/redo, invalid reversal and hole, reopen and shoulder');
