import assert from 'node:assert/strict';
import {checkPrimitive,type Primitive} from '../../src/contracts/primitive';
import {detailFacets,fitDetails} from '../../src/contracts/ShapeDetails';
import {cross,dot,type V3} from '../../src/contracts/spatial';
import {followWall} from '../../src/contracts/WallLinks';
import {support} from '../../src/web/vassalite/PlaneContact';
import {targetSize} from '../../src/web/vassalite/GripMotion';
import {sizing,stretching} from '../../src/web/vassalite/Stretch';
import type {Block,Item} from '../../src/contracts/objects';

export async function verifyDetails(build:(...items:Item[])=>Promise<number>){
  const body=(kind:Primitive['kind'],props:Partial<Primitive>={}):Block=>({
    id:kind,name:kind,color:'#007aff',z:0,
    shape:{kind,width:20,length:20,height:20,wall:2,angle:0,x:0,y:0,cut:false,...props},
  });
  const volume=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5,'volume '+a+' vs '+b);
  for(const p of [body('box',{radius:11}),body('sphere',{steps:2}),body('cylinder',{segments:11}),
    body('cylinder',{bevel:-1}),body('hexagon',{sides:4.5}),body('tube',{sides:10}),body('box',{steps:0})])
    assert.throws(()=>checkPrimitive(p.shape,true));
  assert.equal(fitDetails(body('box',{radius:4,length:5}).shape).radius,2.5);
  assert.equal(fitDetails(body('cylinder',{height:5,bevel:6}).shape).bevel,2.5);
  for(const [original,key] of [[body('box',{radius:4,steps:2}),'radius'],
    [body('cylinder',{bevel:4,segments:2}),'bevel']] as const){
    const s=sizing([original],new Map());
    const next=targetSize(s,2,[20,20,0],1,true,false);
    const doubled=stretching(s,2,next).resize(original) as Block;
    assert.deepEqual(sizing([doubled],new Map()).size,[40,40,40]);
    assert.equal(doubled.shape[key],8);
    volume(await build(doubled),8*await build(original));
    assert.equal(stretching(s,4,[40,20,20]).resize(original).shape?.[key],4);
    assert.equal(stretching(s,4,[6,20,20]).resize(original).shape?.[key],3);
  }
  volume(await build(body('hexagon',{sides:3})),4000);
  volume(await build(body('hexagon',{sides:8})),await build(body('octagon')));
  volume(await build(body('octagon',{sides:6})),await build(body('hexagon')));
  for(const p of [body('box',{radius:2,steps:1}),body('box',{radius:5,height:10}),
    body('box',{radius:10,length:24}),body('box',{radius:10,steps:10}),body('sphere',{steps:3}),
    body('sphere',{steps:9}),body('sphere',{steps:23}),body('cylinder',{sides:3}),
    body('cylinder',{sides:17,bevel:10,segments:4}),body('cylinder',{sides:12,bevel:2,segments:2})]){
    const facets=detailFacets(p.shape);
    const points=facets.flat();
    const target=facets.reduce((v,f)=>v+f.slice(1,-1).reduce((a,b,i)=>a+dot(f[0],cross(b,f[i+2]))/6,0),0);
    const measured=await build(p);
    volume(target,measured);
    assert.ok(target>0);
    for(const n of [[1,0,0],[0,1,0],[0,0,1],[.48,-.64,.6]] as V3[]){
      const low=Math.min(...points.map(v=>dot(n,v)));
      assert.ok(Math.abs(support(p,n,new Map())-low)<1e-7);
    }
    volume(Math.max(...points.map(v=>v[2])),p.shape.height);
    volume(Math.max(...points.map(v=>v[1]))-Math.min(...points.map(v=>v[1])),p.shape.length);
    volume(Math.max(...points.map(v=>v[0]))-Math.min(...points.map(v=>v[0])),p.shape.width);
  }
  const chamfer=await build(body('cylinder',{bevel:2,segments:1}));
  volume(chamfer,Math.PI*(100*16+4*(64+80+100)/3));
  const rounded=await build(body('cylinder',{bevel:2,segments:6}));
  assert.ok(chamfer<rounded&&rounded<2000*Math.PI);
  volume(await build(body('cylinder',{bevel:10,segments:1})),2000*Math.PI/3);
  volume(await build(body('sphere',{steps:24})),4000*Math.PI/3);
  const box=body('box',{radius:3,steps:4});
  const initial=await build(box);
  const tool=body('cylinder',{width:4,length:4,height:20,sides:4,cut:true});
  const result=await build({id:'cut',mode:'union',name:'Вырез',children:[box,tool],color:box.color});
  volume(result,initial-160);
  const linked=body('text',{height:1,width:5,length:15});
  const link={host:'cylinder',level:.3,azimuth:0};
  const fitted=followWall(linked.shape,body('cylinder',{bevel:5}),link);
  volume(fitted.value.length,10);
  volume(fitted.z,10);
  assert.throws(()=>followWall(linked.shape,body('cylinder',{sides:5}),link),/64/);
  assert.throws(()=>followWall(linked.shape,body('cylinder',{bevel:10}),link),/скос/);
}
