import assert from 'node:assert/strict';
import {regenerate} from '../../src/contracts/patternInstances';
import {parseCadDocument} from '../../src';
import {objectsOf,type Block,type Collection} from '../../src/contracts/objects';
import {box,fixture,near,source} from './reference-fixture';

type Test=ReturnType<typeof fixture>;
const stock=()=>({id:'feature.box' as const,payload:{sizeX:60,sizeY:40,sizeZ:10}});
const height=(t:Test,distance:number)=>({id:'feature.editParameter' as const,
  payload:{featureId:t.doc().features[0].id,values:{distance}}});
function block(t:Test,id:string,x=0):Block{
  const b=box(6,5,x);
  b.shape.length=6;
  b.id=id;
  b.z=10;
  b.planeSupport=t.doc().features[0].id;
  return b;
}

for(const grouped of [false,true]){
  const t=fixture();
  const expected=(h:number)=>60*40*h+(grouped?2:1)*180-6*(1-Math.PI/4);
  async function check(c:Test,h:number){
    await c.build(expected(h));
    const part=c.doc(),a=objectsOf(part)!;
    const blocks=grouped?a[0].children!:a;
    assert.equal(blocks.length,grouped?2:1);
    for(const obj of blocks){
      assert.ok(!obj.children);
      near(obj.z,h);
      assert.equal(obj.planeSupport,part.features[0].id);
    }
    const ref=part.stableReferences[0];
    assert.equal(ref.ownerFeatureId,part.features[1].id);
    assert.equal(part.features[2].inputReferences[0],ref.id);
    const mid=ref.locator.mid as number[];
    near(mid[0],0);near(mid[1],-3);near(mid[2],h+5);
  }
  try{
    await t.run(stock());
    await t.build(24000);
    const first=block(t,'first');
    const group:Collection={children:[first,block(t,'other',14)],id:'group',mode:'group',name:'Пара',color:first.color};
    await t.run(grouped?{id:'feature.objects',payload:{objects:[group]}}:source(first));
    await t.build(24000+(grouped?360:180));
    const fillet=await t.app.executeReferenced([t.pick([0,-3,15])],references=>({
      id:'feature.fillet',payload:{references,radius:1},
    }));
    assert.ok(fillet.ok,fillet.error?.message);
    await check(t,10);
    await t.run(height(t,20));
    await check(t,20);
    const saved=t.save();
    const c=fixture(parseCadDocument(saved));
    try{
      await check(c,20);
      await c.run(height(c,7));
      await check(c,7);
      assert.ok((await c.app.undo()).ok);
      assert.equal(c.save(),saved);
      await check(c,20);
      assert.ok((await c.app.redo()).ok);
      await check(c,7);
      await c.run(height(c,10));
      await check(c,10);
    }finally{c.app.dispose();}
  }finally{t.app.dispose();}
}

for(const mode of ['union','common'] as const){
  const t=fixture();
  try{
    await t.run(stock());
    const top=block(t,'top'),side=block(t,'side');
    top.shape.y=19.5;
    side.z=11;
    side.shape.y=20;
    side.shape.basis=[[1,0,0],[0,0,-1],[0,1,0]];
    const group:Collection={mode,children:[top,side],id:'combined',name:'Угол',color:top.color};
    await t.run({id:'feature.objects',payload:{objects:[group]}});
    const expected=24000+(mode==='union'?300:60);
    await t.build(expected);
    const old=t.save();
    const result=await t.app.execute(height(t,20));
    assert.equal(result.ok,false,'Moving just one support of a Boolean body must be rejected');
    assert.equal(t.save(),old,'No partial edit of a support or its stock');
    await t.build(expected);
    assert.ok((await t.app.undo()).ok);
    await t.build(24000);
  }finally{t.app.dispose();}
}
console.log('PASS mixed support: direct and grouped fillet follow two directions, reopen, undo, redo, incompatible unions rejected');

{
  const t=fixture();
  try{
    await t.run(stock());
    const drum=block(t,'drum');
    Object.assign(drum.shape,{kind:'cylinder',width:20,length:20,height:12});
    const label=box(8,1);
    label.id='label';
    Object.assign(label.shape,{kind:'text',text:'О',length:4,wrapRadius:10,
      outlines:[{outline:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],holes:[]}],
      wrapLink:{host:'drum',azimuth:0,level:.5}});
    await t.run(source(drum,label));
    await t.run(height(t,18));
    const moved=objectsOf(t.doc())!;
    near((moved[0] as Block).z,18);
    near((moved[1] as Block).z,24);
    parseCadDocument(t.save());
  }finally{t.app.dispose();}
}
{
  const t=fixture();
  try{
    await t.run(stock());
    const seed=block(t,'seed',12);
    const group=regenerate({id:'radial',name:'Круговой',mode:'group',children:[seed],color:seed.color},
      {kind:'circular',axis:[0,0,1],origin:[0,0,10],count:3,angle:120,stride:1});
    await t.run({id:'feature.objects',payload:{objects:[group]}});
    await t.run(height(t,18));
    const moved=objectsOf(t.doc())![0] as Collection;
    assert.ok(moved.pattern?.kind==='circular');
    near(moved.pattern.origin[2],18);
    for(const obj of moved.children)near((obj as Block).z,18);
    parseCadDocument(t.save());
  }finally{t.app.dispose();}
}
console.log('PASS linked label and circular array origin follow their supports');

for(const nested of [true,false]){
  const t=fixture();
  try{
    await t.run(stock());
    const top=block(t,'top');
    const other=block(t,'other',12);
    delete other.planeSupport;
    const pair:Collection={children:[top,other],mode:'group',id:'pair',name:'Два бруска',color:top.color};
    const mixed:Collection=nested?
      {children:[pair,block(t,'third',-12)],mode:'union',id:'rigid',name:'Составное тело',color:top.color}:
      {...pair,pattern:{kind:'linear',count:2,stride:1,step:[12,0,0]}};
    await t.run({id:'feature.objects',payload:{objects:[mixed]}});
    const old=t.save();
    const result=await t.app.execute(height(t,20));
    assert.equal(result.ok,false);
    assert.match(result.error?.message??'',/разные грани/);
    assert.equal(t.save(),old);
  }finally{t.app.dispose();}
}
console.log('PASS inconsistent nested supports and pattern rollback');
