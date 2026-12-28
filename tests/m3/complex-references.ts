import assert from 'node:assert/strict';
import { parseCadDocument, type CadSketchId } from '../../src';
import type { V3 } from '../../src/contracts/spatial';
import { fixture, near } from './reference-fixture';

type Test=ReturnType<typeof fixture>;
const pi=Math.PI;
const resize=(t:Test,value:number)=>t.run({id:'part.dimension.setValue',payload:{dimensionId:t.doc().dimensions[0].id,value}});
const raise=(t:Test,distance:number)=>t.run({id:'feature.editParameter',payload:{featureId:t.doc().features[0].id,values:{distance}}});

async function base(t:Test,rect=false){
  const {run,doc}=t;
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  if(rect){
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[-30,-20],width:60,height:40}});
    const [a,b]=doc().sketches[0].entities;
    for(const [entity,value] of [[a,60],[b,40]] as const){
      await run({id:'dimension.linear',payload:{sketchId,entityIds:[entity.id],value}});
    }
  }else{
    await run({id:'sketch.line',payload:{sketchId,from:[-30,-20],to:[10,-20]}});
    await run({id:'sketch.arc',payload:{sketchId,center:[10,0],start:[10,-20],end:[10,20]}});
    await run({id:'sketch.line',payload:{sketchId,from:[10,20],to:[-30,20]}});
    await run({id:'sketch.line',payload:{sketchId,from:[-30,20],to:[-30,-20]}});
  }
  await run({id:'sketch.circle',payload:{sketchId,center:[-12,0],diameter:8}});
  const entityId=doc().sketches[0].entities.at(-1)!.id;
  await run({id:'dimension.diameter',payload:{sketchId,entityId,value:8}});
  if(rect)await run({id:'sketch.circle',payload:{sketchId,center:[12,0],diameter:8}});
  await run({id:'sketch.finish',payload:{sketchId}});
  await run({id:'feature.extrude',payload:{sketchId,distance:10}});
  await t.build(10*(rect?2400-32*pi:1600+184*pi));
  return sketchId;
}

for(const name of ['end sketch','hole rim','arc','two holes']){
  const t=fixture(),{doc,run,build,app,pick,save}=t;
  try{
    const rect=name==='two holes';
    const sketchId=await base(t,rect);
    const point:V3=rect?[30,20,5]:name==='hole rim'?[-12,4,10]:name==='arc'?[30,0,10]:[-30,-20,5];
    const result=await app.executeReferenced([pick(point)],references=>name==='hole rim'?
      {id:'feature.chamfer',payload:{references,distance:1}}:{id:'feature.fillet',payload:{references,radius:2}});
    assert.ok(result.ok,result.error?.message);
    await build();
    const rounded=t.core.getLastAnalysis()!.volume;
    if(name==='end sketch'){
      const support=await app.captureReference(pick([0,9,10],'face'));
      const sid=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
      await run({id:'sketch.circle',payload:{sketchId:sid,center:[0,9],diameter:4}});
      await run({id:'sketch.finish',payload:{sketchId:sid}});
      await run({id:'feature.cutExtrude',payload:{sketchId:sid,end:'through-all'}});
      await build(rounded-40*pi);
      const rim=await app.executeReferenced([pick([0,11,10])],references=>({
        id:'feature.chamfer',payload:{references,distance:1},
      }));
      assert.ok(rim.ok,rim.error?.message);
      await build(rounded-40*pi-7*pi/3);
      await run({id:'feature.editParameter',payload:{
        featureId:doc().features[2].id,values:{'profile.X':5,'profile.Y':7},
      }});
      await build(rounded-40*pi-7*pi/3);
      const location=doc().stableReferences.at(-1)!.locator.mid as V3;
      near(location[0],5);near(location[1],7);
      near(t.area([0,5,10]),1600+184*pi-(4-pi)-9*pi);
    }
    const ids=doc().stableReferences.map(r=>r.id);
    if(rect){
      const live=doc(),before=save();
      const payload={dimensionId:live.dimensions[0].id,value:20};
      const rejected=await app.execute({id:'part.dimension.setValue',payload});
      assert.equal(rejected.ok,false,'the holes would leave the outer boundary');
      assert.equal(doc(),live);
      assert.equal(save(),before);
      const stale=JSON.parse(before);
      stale.stableReferences[0].locator.mid[0]+=.001;
      const migrated=fixture(parseCadDocument(JSON.stringify(stale)));
      try{
        const snapshot=migrated.save();
        const changed=await migrated.app.execute({id:'part.dimension.setValue',payload:{...payload,value:90}});
        assert.equal(changed.ok,false,'a nearby edge is not a valid match');
        assert.equal(migrated.save(),snapshot);
      }finally{migrated.app.dispose();}
      const pending=app.execute({id:'part.dimension.setValue',payload:{...payload,value:90}});
      await run({id:'part.color',payload:{color:'#2399ab'}});
      assert.equal((await pending).error?.code,'CAD_OPERATION_SUPERSEDED');
      assert.equal(doc().metadata?.color,'#2399ab');
      assert.equal(doc().dimensions[0].value,60);
    }
    const original=save();
    await resize(t,rect?90:14);
    const volume=(h:number)=>{
      if(rect)return (90*40-32*pi-4+pi)*h;
      const whole=(1600+151*pi)*h;
      if(name==='end sketch')return whole-(4*pi+4-pi)*h-7*pi/3;
      if(name==='hole rim')return whole-pi*(7+1/3);
      return whole-(10*(1600+184*pi)-rounded);
    };
    await build(volume(10));
    assert.equal((await app.undo()).ok,true);
    assert.equal(save(),original);
    assert.equal((await app.redo()).ok,true);
    await raise(t,24);
    await build(volume(24));
    const edge=doc().stableReferences[0].locator;
    const mid=rect?[45,20,12]:name==='hole rim'?[-12,0,24]:name==='arc'?[10+40/pi,0,24]:[-30,-20,12];
    (edge.mid as V3).forEach((v,i)=>near(v,mid[i]));
    if(name==='hole rim')near(Number(edge.radius),7);
    if(name==='arc')near(Number(edge.length),20*pi);
    if(name==='end sketch')near((doc().stableReferences.at(-1)!.locator.mid as V3)[2],24);
    const next=fixture(parseCadDocument(save()));
    try{
      await next.build(volume(24));
      await next.run({id:'feature.extrude',payload:{editId:next.doc().features[0].id,sketchId,distance:32}});
      await next.build(volume(32));
      assert.deepEqual(next.doc().stableReferences.map(r=>r.id),ids);
    }finally{next.app.dispose();}
    console.log('PASS',name,'changed dimension, undo, redo, extrusion 10→24, reopen, 24→32');
  }finally{app.dispose();}
}

{
  const {run,app,doc,build,pick,save}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'YZ'}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:24}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    await build(1440*pi);
    const r=await app.executeReferenced([pick([10,0,12])],references=>({
      id:'feature.chamfer',payload:{references,distance:1},
    }));
    assert.ok(r.ok,r.error?.message);
    await run({id:'feature.editParameter',payload:{featureId:doc().features[0].id,
      values:{'profile.X':-12,'profile.Y':9,'profile.diameter':30,distance:22}}});
    const volume=pi*(225*22-15+1/3);
    await build(volume);
    const ref=doc().stableReferences[0].locator;
    (ref.mid as V3).forEach((v,i)=>near(v,[22,-12,9][i]));
    near(Number(ref.radius),15);
    const copy=fixture(parseCadDocument(save()));
    try{await copy.build(volume);}finally{copy.app.dispose();}
    console.log('PASS YZ cylinder, centre, diameter, distance and chamfer after reopen');
  }finally{app.dispose();}
}
