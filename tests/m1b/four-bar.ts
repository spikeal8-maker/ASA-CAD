import assert from 'node:assert/strict';
import { CadApplicationImpl } from '../../src/application/CadApplicationImpl';
import { editComponent } from '../../src/application/commands/AssemblyComponent';
import { availableDrives,positionAt } from '../../src/application/InspectionPositions';
import { createEmptyCadDocument,parseCadDocument,serializeCadDocument,
  type CadAssemblyDocument,type CadTransform } from '../../src/contracts/document';
import { jointFrame,type Joint } from '../../src/contracts/assemblyJoints';
import { barSpec,solveLoop,type FourBarSpec } from '../../src/contracts/fourBar';
import { composePose as pose,neutral } from '../../src/contracts/jointTransforms';
import type { ComponentEdit } from '../../src/contracts/commands';

const loop=createEmptyCadDocument('assembly');
editComponent(loop,{op:'exampleLoop'});
const save=serializeCadDocument;
const open=(d:CadAssemblyDocument)=>parseCadDocument(save(d)) as CadAssemblyDocument;
const driver=(d:CadAssemblyDocument)=>d.mates[0] as Joint;
const id=driver(loop).id,spec=(d:CadAssemblyDocument)=>structuredClone(barSpec(d,driver(d)));
const initial=save(loop);
const motions=availableDrives(loop);
assert.equal(motions.length,1);
assert.deepEqual(motions[0].joint,driver(loop));
const travel={axis:'angle' as const,id,steps:360,from:-180,to:180};
const near=(t:CadTransform,u:CadTransform)=>t.translation.forEach((v,i)=>assert.ok(Math.abs(v-u.translation[i])<1e-7));
const lift=(t:CadTransform,n:number)=>pose(t,{...neutral(),translation:[0,0,n]});
function closure(d:CadAssemblyDocument,poses=d.occurrences.map(o=>o.transform)){
  const s=spec(d),[a,b,g,c]=s.gaps;
  const [base,crank,rod,rocker]=s.bars.map(({start,end},i)=>{
    const at=(f:typeof start)=>pose(poses[i],jointFrame(d.occurrences[i],f));
    return {start:at(start),end:at(end)};
  });
  // Independent of the circle-intersection calculation, the two halves
  // of each physical bearing must arrive at the same world location.
  near(lift(base.start,a),crank.start);
  near(lift(crank.end,b),rod.start);
  near(lift(base.end,g),rocker.start);
  near(lift(rocker.end,c),rod.end);
}
for(const side of [1,-1] as const){
  const copy=open(loop);
  editComponent(copy,{op:'fourBar',id,spec:{...spec(copy),side}});
  const before=save(copy),sample=positionAt(copy,travel);
  for(let i=0;i<=360;i++){
    const p=sample(i/360).poses;
    closure(copy,p);
    const [x,y]=p[2].translation,a=(i-180)*Math.PI/180;
    assert.ok(Math.hypot(x-24*Math.cos(a),y-24*Math.sin(a))<1e-8);
    const [,,z,w]=p[2].rotationQuaternion;
    assert.equal(Math.sign((86-x)*2*z*w+y*(1-2*z*z)),side);
  }
  assert.equal(save(copy),before);
}
console.log('PASS 722 positions on two branches with closed A/B/C/D and isolated inspection poses');

const rotated=open(loop);
editComponent(rotated,{op:'rotate',id:rotated.occurrences[0].id,axis:'Y',degrees:71});
editComponent(rotated,{op:'move',id:rotated.occurrences[0].id,translation:[-14,58,21]});
const angled=spec(rotated);
angled.bars[1].end={origin:[0,24,0],axis:[0,0,1]};
angled.bars[2].start={origin:[10,5,4],axis:[1,0,0]};
angled.bars[2].end={origin:[10,5,78],axis:[1,0,0]};
angled.angle=-31;
editComponent(rotated,{op:'fourBar',id,spec:angled});
closure(open(rotated));
const same=spec(rotated);
same.bars[3].end={origin:[46,0,0],axis:[0,0,-1]};
same.gaps[3]=solveLoop(rotated,same,jointFrame,true).closing;
editComponent(rotated,{op:'fourBar',id,spec:same});
closure(open(rotated));
const reject=(cmd:ComponentEdit,reason?:RegExp)=>{
  assert.throws(()=>editComponent(loop,cmd),reason??Error);
  assert.equal(save(loop),initial);
};
function invalid(change:(s:FourBarSpec)=>void,reason?:RegExp){
  const s=spec(loop);
  change(s);
  reject({op:'fourBar',id,spec:s},reason);
}
invalid(s=>{s.angle=180;s.bars[2].end={origin:[64,0,0],axis:[0,0,1]};},/Мёртвая/);
invalid(s=>{s.angle=0;s.bars[1].end={origin:[86,0,0],axis:[0,0,1]};},/совпали/);
invalid(s=>{s.bars[2].end={origin:[2,0,0],axis:[0,0,1]};},/не замыкаются/);
invalid(s=>{s.bars[0].end=s.bars[0].start;},/совпадают/);
invalid(s=>{s.bars[3].end.axis=[1,0,0];},/параллельны/);
invalid(s=>{s.bars[3].end.origin=[NaN,0,0];});
invalid(s=>{s.limit=[50,85];},/пределах/);
invalid(s=>{s.gaps[3]=5;},/высоте/);
invalid(s=>{s.side=0 as 1;});
reject({op:'detach',id:loop.mates[1].id},/ведущий/);
reject({op:'exampleLoop'},/пустую/);
reject({op:'remove',id:loop.occurrences[3].id});
const stale=open(loop);
stale.mates[1].parameters.values={angle:18};
assert.throws(()=>open(stale));
const flipped=open(loop);
driver(flipped).parameters.loop!.side=-1;
assert.throws(()=>open(flipped));
const damaged=open(loop);
damaged.mates.splice(2,1);assert.throws(()=>open(damaged));
console.log('PASS rotated frame, local reversed axes, singularity, wrong branch, gap, limits, stale JSON, atomic rejection');

const changed=open(loop),rod=changed.occurrences[2],part=structuredClone(rod.part!);
rod.source.projectId='project';delete rod.source.versionId;
part.constructions![1].values=['68 0 0'];
editComponent(changed,{op:'refresh',ids:[rod.id],projectId:'project',from:1,revision:2,part});
closure(open(changed));assert.notDeepEqual(changed.mates[1].parameters.values,loop.mates[1].parameters.values);
const previous=save(changed);
part.constructions!.pop();
assert.throws(()=>editComponent(changed,{op:'refresh',ids:[rod.id],projectId:'project',from:2,revision:3,part}));
assert.equal(save(changed),previous);
const toggled=open(loop);
editComponent(toggled,{op:'suppressJoint',id,suppressed:true});
assert.ok(toggled.mates.every(m=>m.suppressed));
editComponent(toggled,{op:'move',id:rod.id,translation:[10,11,12]});
editComponent(toggled,{op:'suppressJoint',id,suppressed:false});
closure(open(toggled));
editComponent(toggled,{op:'detach',id});
assert.equal(toggled.mates.length,0);
assert.ok(toggled.occurrences.every(o=>o.fixed));
const app=new CadApplicationImpl(open(loop),{
  recompute:async()=>({ok:true,diagnostics:[],runtimeRevision:'1'}),
  captureReference:async()=>{throw Error('Unexpected capture');},dispose:()=>{},
});
try{
  const result=await app.execute({id:'assembly.component',payload:{op:'fourBar',id,spec:{...spec(loop),angle:127}}});
  assert.ok(result.ok);const next=save(app.getDocument());
  assert.notEqual(next,initial);
  await app.undo();assert.equal(save(app.getDocument()),initial);
  await app.redo();assert.equal(save(app.getDocument()),next);
  closure(app.getDocument() as CadAssemblyDocument);
}finally{app.dispose();}
console.log('PASS named pins on revision update, missing datum, suspend/restore, detach, history');
