import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {construct,constructionTools} from '../../src/contracts/construction';
import {jointFields} from '../../src/contracts/construction/metalJoints';
import {solidSource} from '../../src/contracts/construction/solids';
import {shells} from '../../src/contracts/importedBody';
import {excludedOf,objectsOf} from '../../src/contracts/objects';
import {fixture,near,box,source} from './reference-fixture';

const flat={...box(30,1,15),id:'first'};
const side={...box(1,12,32.5),id:'second',z:3};
const values=jointFields(flat,side);
assert.deepEqual(values,['0 -20 0','40','1','2','30','12','90','0.44']);
assert.throws(()=>jointFields(flat,flat));
assert.throws(()=>jointFields(flat,{...side,shape:{...side.shape,width:1.5}}));
assert.throws(()=>jointFields(flat,{...side,shape:{...side.shape,y:4}}));
assert.throws(()=>jointFields(flat,side,15));
const {run,save,app,doc,build}=fixture();
try{
  await run(source(flat,side));
  await build(1680);
  const connect={id:'feature.construction' as const,payload:{op:'create' as const,
    name:'Соединение',tool:'joinBend',target:flat.id,partner:side.id,values}};
  const before=save();
  const fail=await app.execute({...connect,payload:{...connect.payload,values:jointFields(flat,{...side,z:4})}});
  assert.equal(fail.ok,false);
  assert.equal(save(),before);
  await run(connect);
  const expected=40*(30+12+.5*(3*3-2*2)*12*Math.sin(Math.PI/24));
  await build(expected);
  const saved=save();
  assert.deepEqual(excludedOf(doc()),[flat,side]);
  assert.ok((await app.undo()).ok);
  await build(1680);
  assert.ok((await app.redo()).ok);
  await build(expected);
  await app.replaceDocument(parseCadDocument(saved));
  await build(expected);
  assert.deepEqual(excludedOf(doc()),[flat,side]);
  const solid=objectsOf(doc())![0];
  assert.deepEqual(solid.construction?.values,values);
  near(solid.shape!.width,33);
  near(solid.shape!.height,15);
  await run({id:'feature.construction',payload:{op:'create',name:'Разогнуть',tool:'unbend',target:solid.id,values}});
  await build(40*(30+12+(2+.44)*Math.PI/2));
  console.log('PASS XY/YZ 90° join, both sources, fixed outer dimensions, undo/redo, save/reopen, unfolding');
}finally{app.dispose();}

const defaults=constructionTools.sheetCorner.fields.map(f=>f[2]);
const shape=(gap:number,over:number)=>{
  const raw=[...defaults.slice(0,4),'7','13',String(gap),String(over)];
  return shells(solidSource(construct('sheetCorner',raw)).shape.source);
};
for(const [gap,over] of [[0,1],[0,.5],[.3,1],[.3,0],[.3,.3]]){
  const closed=shape(gap,over);
  assert.equal(closed.length,1);
  near(closed[0].volume,40*30+(39+over)*7+(29-gap)*13);
}
for(const [gap,over] of [[0,0],[29,1],[.3,2],[-1,1],[.6,-1]])assert.throws(()=>shape(gap,over));
console.log('PASS five manifold corner joints and five invalid inputs');
