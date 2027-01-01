import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {commitPartEdit} from '../../src/application/CommitSourceObjects';
import {profileSources} from '../../src/application/commands/StretchRoundProfile';
import {roundEdit} from '../../src/web/vassalite/roundEdit';
import {fixture,near} from './reference-fixture';
import {plateWithHoles,plate,halfDisk} from './round-history-sample';

function edit(t:ReturnType<typeof fixture>,sketch=0,index=0){
  const part=t.doc(),s=part.sketches[sketch];
  const editor=roundEdit(part,s,profileSources(s)[index]);
  const apply=(x:number,y:number,r:number)=>commitPartEdit(t.app,part,editor.command([x,y,r,r*2].map(String)));
  return {...editor,apply};
}
async function array(){
  const initial=await plateWithHoles();
  const ids=initial.features.map(f=>f.id),links=initial.stableReferences.map(r=>r.id);
  const t=fixture(initial);
  try{
    await t.build(plate(4));
    assert.equal(profileSources(t.doc().sketches[1]).length,1);
    const {apply,preview}=edit(t,1);
    const before=t.save();
    const outline=preview(['-11','-3','5','10']);
    assert.equal(outline.changed,true);
    assert.deepEqual(outline.entities[1].data,{...initial.sketches[1].entities[1].data,center:[13,-3],diameter:10});
    assert.equal(t.save(),before);
    assert.ok(await apply(-11,-3,5));
    await t.build(plate(5));
    const circles=t.doc().sketches[1].entities;
    assert.deepEqual(circles,outline.entities);
    assert.deepEqual(t.doc().features.map(f=>f.id),ids);
    assert.deepEqual(t.doc().stableReferences.map(r=>r.id),links);
    assert.equal(t.doc().sketches[1].dimensionIds.length,1);
    assert.ok((await t.app.undo()).ok);
    await t.build(plate(4));
    assert.equal(t.doc().sketches[1].dimensionIds.length,0);
    assert.ok((await t.app.redo()).ok);
    await t.build(plate(5));
    const saved=t.save();
    await assert.rejects(edit(t,1).apply(-12,0,13),/пересекаться/);
    assert.equal(t.save(),saved);
    const loaded=fixture(parseCadDocument(saved));
    try{
      await loaded.build(plate(5));
      const dim=loaded.doc().sketches[1].dimensionIds[0];
      assert.ok(await edit(loaded,1).apply(-12,0,6));
      await loaded.build(plate(6));
      assert.deepEqual(loaded.doc().sketches[1].dimensionIds,[dim]);
      assert.deepEqual(loaded.doc().features.map(f=>f.id),ids);
      await loaded.run({id:'part.dimension.setValue',payload:{dimensionId:dim,value:12,
        formulas:[{id:dim,name:'D',expression:'6 * 2'}]}});
      const linked=edit(loaded,1);
      assert.equal(linked.canSize,false);
      assert.equal(linked.canMove,true);
      assert.throws(()=>linked.command(['-12','0','7','14']),/связями/);
    }finally{loaded.app.dispose();}
  }finally{t.app.dispose();}
}
async function arc(){
  const t=fixture(await halfDisk());
  try{
    await t.build(300*Math.PI);
    const {apply}=edit(t);
    const links=t.doc().constraints.map(c=>c.id);
    assert.ok(links.length);
    assert.ok(await apply(2,-2,14));
    await t.build(588*Math.PI);
    const loaded=fixture(parseCadDocument(t.save()));
    try{
      await loaded.build(588*Math.PI);
      const edge=loaded.doc().sketches[0].entities[1];
      assert.ok(edge.type==='line');
      near(edge.data.from[0],-12);near(edge.data.to[0],16);
      near(edge.data.from[1],-2);near(edge.data.to[1],-2);
      assert.deepEqual(loaded.doc().constraints.map(c=>c.id),links);
    }finally{loaded.app.dispose();}
  }finally{t.app.dispose();}
}

async function revolution(){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await t.run({id:'sketch.circle',payload:{sketchId,center:[0,12],diameter:6}});
    const free=edit(t);
    assert.equal(free.id,'sketch.change');
    assert.ok(await free.apply(0,14,4));
    await t.run({id:'feature.revolve',payload:{sketchId,angle:360,axis:'horizontal'}});
    const torus=(r:number,h:number)=>2*Math.PI**2*r*r*h;
    await t.build(torus(4,14));
    const ring=edit(t);
    assert.equal(ring.id,'feature.editParameter');
    assert.ok(await ring.apply(1,15,5));
    await t.build(torus(5,15));
    const [driver]=t.doc().dimensions;
    assert.equal(driver.type,'diameter');near(driver.value,10);
    assert.ok(await edit(t).apply(1,15,6));
    assert.equal(t.doc().dimensions[0].id,driver.id);
    await t.build(torus(6,15));
  }finally{t.app.dispose();}
}
async function nested(){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await t.run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:40}});
    await t.run({id:'sketch.arc',payload:{sketchId,center:[0,0],start:[5,0],end:[-5,0]}});
    await t.run({id:'sketch.line',payload:{sketchId,from:[-5,0],to:[5,0],orientation:'horizontal'}});
    await t.run({id:'feature.extrude',payload:{sketchId,distance:10}});
    await t.build((400-12.5)*Math.PI*10);
    const before=t.save();
    await assert.rejects(edit(t,0,1).apply(30,0,5),/вложенность/);
    assert.equal(t.save(),before);
    assert.ok(await edit(t,0,1).apply(1,1,7));
    await t.build((400-24.5)*Math.PI*10);
  }finally{t.app.dispose();}
}
async function roundedPlate(){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await t.run({id:'sketch.rectangle',payload:{sketchId,origin:[0,0],width:40,height:30}});
    const [a,b]=t.doc().sketches[0].entities;
    await t.run({id:'sketch.fillet',payload:{sketchId,entityIds:[a.id,b.id],radius:3}});
    await t.run({id:'feature.extrude',payload:{sketchId,distance:10}});
    const rounded=(r:number)=>10*(1200-(1-Math.PI/4)*r**2);
    await t.build(rounded(3));
    const links=t.doc().constraints.map(c=>c.id);
    const corner=edit(t);
    assert.ok(corner.connector);
    const [x,y]=corner.initial.map(Number);
    assert.ok(await corner.apply(x,y,6));
    await t.build(rounded(6));
    assert.deepEqual(t.doc().constraints.map(c=>c.id),links);
  }finally{t.app.dispose();}
}
async function fillets(pair:boolean){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await t.run({id:'sketch.arc',payload:{sketchId,center:[-10,0],start:[0,0],end:[-10,10]}});
    if(pair)await t.run({id:'sketch.arc',payload:{sketchId,center:[0,-10],start:[10,-10],end:[0,0]}});
    else await t.run({id:'sketch.line',payload:{sketchId,from:[0,0],to:[18,0]}});
    const [a,b]=t.doc().sketches[0].entities;
    const id=await t.run({id:'sketch.fillet',payload:{sketchId,entityIds:[a.id,b.id],radius:2}});
    const connector=edit(t,0,pair?2:1);
    assert.ok(connector.connector);
    assert.equal(connector.canMove,false);
    const [x,y]=connector.initial.map(Number);
    assert.ok(await connector.apply(x,y,3));
    const [parent,other,newArc]=t.doc().sketches[0].entities;
    assert.ok(parent.type==='arc'&&newArc.type==='arc'&&newArc.id===id);
    near(newArc.data.radius,3);
    const [u,v]=newArc.data.center;
    near(Math.hypot(u+10,v),13);
    if(pair)near(Math.hypot(u,v+10),13);
    else {assert.ok(other.type==='line');near(other.data.from[0],u);near(v,3);}
  }finally{t.app.dispose();}
}
await array();
await arc();
await revolution();
await nested();
await roundedPlate();
await fillets(false);await fillets(true);
console.log('PASS profile history: linked holes + face boss + formulas, undo/redo, overlap rollback, arc+chord, torus, three kinds of fillet');
