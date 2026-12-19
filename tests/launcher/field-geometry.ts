import assert from 'node:assert/strict';
import type {Block,Collection} from '../../src/contracts/objects';
import {onCylinder} from '../../src/web/vassalite/CylinderContact';
import {apply,plus,identity,orientation,spin,type V3} from '../../src/contracts/spatial';
import {targetSize} from '../../src/web/vassalite/GripMotion';
import {planeBounds,resizeProfile,sizing,stretching} from '../../src/web/vassalite/Stretch';
import {fieldGeometry,reflect} from '../../src/web/vassalite/FieldGeometry';
import {regenerate} from '../../src/web/vassalite/spatialItems';

const stock:Block={id:'a',name:'A',z:3,color:'#900000',
  shape:{kind:'box',x:9,y:2,width:12,length:16,height:20,angle:0,wall:1,cut:false}};
const selection=sizing([stock],new Map());
for(const [k,d] of [[4,[6,0,0]],[5,[0,8,0]],[6,[0,0,10]]] as [number,V3][]){
  const next=targetSize(selection,k,d,1,true,true);
  assert.deepEqual(next,[24,32,40]);
  const out=stretching(selection,7,next).resize(stock);
  assert.deepEqual(sizing([out],new Map()).center,selection.center);
}
// Local generator dimensions stay intact while the grips follow the workplane.
const flat:Block={...stock,shape:{...stock.shape,width:20,length:20}};
const tilt=spin(identity[1],45);
const tilted:Block={...flat,shape:{...flat.shape,basis:tilt}};
const extent=planeBounds([tilted],new Map(),identity);
const approx=(a:V3,b:V3)=>assert.ok(a.every((x,i)=>Math.abs(x-b[i])<1e-6),a+' / '+b);
approx(extent.size,[Math.sqrt(800),20,Math.sqrt(800)]);
approx(planeBounds([flat],new Map(),identity,{rotation:tilt,center:[9,2,3]}).base,extent.base);
approx(planeBounds([tilted],new Map(),tilt).size,[20,20,20]);
const wide=stretching(extent,4,[40,20,extent.size[2]]).resize(tilted) as Block;
assert.ok(wide.shape.deform);
const widened=planeBounds([wide],new Map(),identity);
approx(widened.size,[40,20,Math.sqrt(800)]);
assert.ok(Math.abs(widened.base[0]-20-extent.base[0]+extent.size[0]/2)<1e-7);
assert.deepEqual(resizeProfile(wide,1,24).shape.deform,wide.shape.deform);

const drum:Block={...tilted,shape:{...tilted.shape,kind:'tube'}};
const point=plus([9,2,3],apply(tilt,[9.99,0,13]));
const text={...flat.shape,kind:'text' as const,text:'Т',length:8,height:2,
  outlines:[{outline:[[-.5,-.5],[.5,-.5],[0,.5]] as [number,number][],holes:[]}]};
const stamp=onCylinder(text,drum,point,tilt[0]);
assert.equal(stamp.value.wrapRadius,10);
approx([stamp.value.x,stamp.value.y,stamp.z],plus([9,2,3],apply(tilt,[10,0,13])));
approx(stamp.value.basis![1],tilt[2]);
approx(stamp.value.basis![2],tilt[0]);
assert.throws(()=>onCylinder(text,drum,point,tilt[2]),/стенку/);
assert.throws(()=>onCylinder(text,drum,point,[-1,0,0]),/стенку/);
const wedge:Block={...stock,shape:{...stock.shape,kind:'wedge',angle:27,basis:spin(identity[0],34)}};
const center:V3=[-4,10,12];
for(let i=0;i<3;i++){
  const S=spin(identity[i],180).map(v=>v.map(x=>-x) as V3) as typeof identity;
  const mirrored=reflect(wedge,center,S);
  assert.ok(mirrored.shape?.flip);
  const restored=reflect(mirrored,center,S);
  assert.ok(restored.shape);
  const before=orientation(wedge.shape).flat();
  assert.ok(orientation(restored.shape).flat().every((n,j)=>Math.abs(n-before[j])<1e-8));
  assert.ok(Math.abs(restored.z-wedge.z)<1e-8);
}
const root:Collection={id:'g',mode:'group',color:'#900000',name:'Row',children:[stock]};
const ring=regenerate(root,{kind:'circular',stride:1,count:3,axis:[0,0,1],angle:120,origin:[0,0,0]});
const flipped=fieldGeometry([ring],identity,new Map()).plan(true,0,.5).next[0];
assert.ok(flipped.children&&flipped.pattern);
const rebuilt=regenerate(flipped,flipped.pattern);
for(const [i,c] of flipped.children.entries()){
  const p=rebuilt.children[i].shape;
  assert.ok(p&&c.shape);
  assert.ok(Math.abs(c.shape.x-p.x)<1e-6&&Math.abs(c.shape.y-p.y)<1e-6);
}
console.log('PASS selection handles, mirrored frames and linked instances');
