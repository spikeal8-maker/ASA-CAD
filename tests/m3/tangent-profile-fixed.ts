import assert from 'node:assert/strict';
import {parseCadDocument,type CadPartDocument,type CadPoint2 as P} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {previewRound,roundRelations} from '../../src/application/commands/StretchRoundProfile';
import {endpoints} from '../../src/application/commands/TangentChain';
import {evidence,fixture,near} from './reference-fixture';
import {fixedSegment,segmentVolume} from './tangent-profile-fixed-sample';

type Test=ReturnType<typeof fixture>;
function change(t:Test,radius:number,center?:P){
  const s=t.doc().sketches[0],arc=s.entities[0];
  assert.ok(arc.type==='arc');
  const [x,y]=center??arc.data.center;
  return commitPartEdit(t.app,t.doc(),{id:'sketch.change',payload:{
    sketchId:s.id,entityIds:[arc.id],mode:'sketch.stretch',copy:false,picks:[],
    anchor:arc.data.center,values:{x,y,radius},
  }});
}
const links=(part:CadPartDocument)=>({
  sketches:part.sketches.map(({entities,...s})=>({...s,arcId:entities[0].id,chord:entities[1]})),
  constraints:part.constraints,features:part.features,
  dimensions:part.dimensions.map(({value,...d})=>d),
});

async function check({major=false,reverse=false,explicit=true,vertical=false}={}){
  const model=await fixedSegment({major,reverse,explicit,vertical});
  const original=structuredClone(links(model));
  const {id:dimensionId}=model.dimensions[0],featureId=model.features[0].id;
  const point=(a:P,b:P)=>{near(a[0],b[0]);near(a[1],b[1]);};
  async function verify(t:Test,r:number){
    await t.build(segmentVolume(r,major));
    assert.deepEqual(links(t.doc()),original);
    const [arc,line]=t.doc().sketches[0].entities;
    assert.ok(arc.type==='arc'&&line.type==='line');
    const y=(major?1:-1)*Math.sqrt(r*r-9);
    point(arc.data.center,vertical?[7-y,11]:[0,y]);
    near(arc.data.radius,r);near(t.doc().dimensions[0].value,r);
    const [a,b]=endpoints(arc);
    point(a,reverse?line.data.from:line.data.to);
    point(b,reverse?line.data.to:line.data.from);
    const minor=2*Math.asin(3/r);
    near(arc.data.endAngle-arc.data.startAngle,major?2*Math.PI-minor:minor);
  }
  const t=fixture(model);
  try{
    await verify(t,5);
    const before=t.save(),s=t.doc().sketches[0],arc=s.entities[0];
    if(!vertical&&explicit&&!major)evidence('chord',before);
    assert.ok(arc.type==='arc');
    const state=roundRelations(t.doc(),s,arc);
    assert.ok(!state.canMove&&state.canSize&&state.followsCenter);
    const preview=(r:number)=>previewRound(s,arc,arc.data.center,r,undefined,t.doc());
    assert.throws(()=>preview(2.99),/Хорда/);
    const expected=preview(6);
    assert.equal(expected[1],s.entities[1]);
    assert.equal(t.save(),before);
    assert.ok(await change(t,6));
    await verify(t,6);
    const after=t.save();
    assert.ok((await t.app.undo()).ok);assert.equal(t.save(),before);
    await assert.rejects(change(t,2.99),/Хорда/);
    await assert.rejects(change(t,6,[2,1]),/хорда/);
    assert.equal(t.save(),before);
    assert.ok((await t.app.redo()).ok);assert.equal(t.save(),after);
    const loaded=fixture(parseCadDocument(after));
    try{
      await verify(loaded,6);
      const {doc,app,save}=loaded;
      const parameter=(r:number)=>commitPartEdit(app,doc(),{id:'feature.editParameter',
        payload:{featureId,values:{['dimension.'+dimensionId]:r}}});
      const set=(value:number,expression?:string)=>commitPartEdit(app,doc(),{id:'part.dimension.setValue',
        payload:{dimensionId,value,...(expression&&{formulas:[{id:dimensionId,name:'R',expression}]})}});
      await assert.rejects(parameter(2.99),/Хорда/);
      await assert.rejects(set(2.99),/Хорда/);
      await assert.rejects(set(2,'4 / 2'),/Хорда/);
      assert.equal(save(),after);
      assert.ok(await parameter(7));await verify(loaded,7);
      assert.ok(await set(5));await verify(loaded,5);
      if(!major){assert.ok(await set(3));await verify(loaded,3);}
      assert.ok(await set(6,'2 * 3'));await verify(loaded,6);
      const locked=save();
      await assert.rejects(change(loaded,7),/формул/);
      assert.equal(save(),locked);
      const reopened=fixture(parseCadDocument(locked));
      try{await verify(reopened,6);}finally{reopened.app.dispose();}
    }finally{loaded.app.dispose();}
  }finally{t.app.dispose();}
}

await check();
await check({major:true,reverse:true,vertical:true});
await check({explicit:false,reverse:true});
console.log('PASS fixed 6 mm chord: R5 → R6, endpoints, major/minor, preview, formula, parameter, rollback, undo/redo and OCC reopen');
