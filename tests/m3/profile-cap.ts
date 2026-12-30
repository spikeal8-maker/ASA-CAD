import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {objectsOf} from '../../src/contracts/objects';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {profileNodes} from '../../src/web/vassalite/profileNodes';
import {cap} from './cap-sample';
import {support,expected} from './profile-cap-sample';
import {fixture} from './reference-fixture';

const {doc,run,build,app,save}=fixture(await support());
try{
  const ids=()=>[...doc().features,...doc().sketches[0].entities,...objectsOf(doc())!].map(e=>e.id);
  const old=ids();
  const original=save();
  const move=(x:number,y:number)=>{
    const m=profileNodes(doc(),doc().sketches[0]);
    return commitPartEdit(app,doc(),{id:'sketch.change',payload:m.input(m.drag(m.points,2,[x,y]))});
  };
  await assert.rejects(move(-50,15));
  assert.equal(save(),original);
  assert.ok(await move(-4,15));
  await build(expected(-4,16.4));
  const edited=save();
  assert.ok((await app.undo()).ok);assert.equal(save(),original);
  assert.ok((await app.redo()).ok);assert.equal(save(),edited);
  await app.replaceDocument(parseCadDocument(edited));
  await build(expected(-4,16.4));assert.deepEqual(ids(),old);
  const [lid,wall]=doc().constructions!;
  const peel={id:'feature.construction' as const,payload:{op:'sewSurface' as const,id:lid.id,other:wall.id,join:false}};
  const change=(z:number)=>commitPartEdit(app,doc(),{id:'feature.construction',
    payload:{op:'edit',item:{...lid,values:cap(z)[0].values}}});
  assert.equal((await app.execute(peel)).ok,false);
  await assert.rejects(change(-5));
  assert.equal(save(),edited);
  assert.ok(await change(22.8));
  await build(expected(-4,22.8));assert.deepEqual(ids(),old);
  const raised=save();
  await app.undo();assert.equal(save(),edited);
  await app.redo();assert.equal(save(),raised);
  await app.replaceDocument(parseCadDocument(raised));
  await build(expected(-4,22.8));
  const bad=JSON.parse(raised);bad.constructions=[];
  assert.throws(()=>parseCadDocument(bad),/оболочк/);
  await run({id:'feature.construction',payload:{op:'unlinkShell',id:lid.id}});
  assert.ok(await change(16.4));
  await build(expected(-4,22.8));
  await run({id:'feature.construction',payload:{op:'edit',item:{...doc().constructions![0],hidden:false}}});
  await run(peel);await build(expected(-4,22.8));
  console.log('PASS profile node, downstream hole, linked dome 4000→4800 mm³, reload, undo, rejection, detach and unsew');
}finally{app.dispose();}

{
  const {doc,run,build,app,save}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[0,0],width:25,height:12}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:4}});
    await build(1200);
    const m=profileNodes(doc(),doc().sketches[0]);
    const ids=doc().constraints.map(c=>c.id);
    const points=m.drag(m.points,2,[36,15]);
    assert.deepEqual(points,[[0,0],[36,0],[36,15],[0,15]]);
    assert.ok(await commitPartEdit(app,doc(),{id:'sketch.change',payload:m.input(points)}));
    await app.replaceDocument(parseCadDocument(save()));
    assert.deepEqual(doc().constraints.map(c=>c.id),ids);
    await build(2160);
    console.log('PASS profile rectangle: connected vertices, retained horizontal/vertical constraints, reload');
  }finally{app.dispose();}
}
