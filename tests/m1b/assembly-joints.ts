import assert from 'node:assert/strict';
import { CadApplicationImpl } from '../../src/application/CadApplicationImpl';
import { editComponent } from '../../src/application/commands/AssemblyComponent';
import { createEmptyCadDocument, parseCadDocument, serializeCadDocument,
  type CadAssemblyDocument, type CadTransform } from '../../src/contracts/document';
import { createCadId, type CadMateId, type CadStableReferenceId } from '../../src/contracts/ids';
import { isJoint, type JointSpec } from '../../src/contracts/assemblyJoints';
import { samePose } from '../../src/contracts/jointTransforms';
import type { V3 } from '../../src/contracts/spatial';

const pin=createCadId<CadStableReferenceId>('ref_datum');
const doc=createEmptyCadDocument('assembly');
const part=createEmptyCadDocument('part');
part.constructions=[{id:pin,name:'Центр',tool:'jointOrigin',values:['2 0 0']}];
function add(translation:V3){
  editComponent(doc,{op:'add',placement:{
    name:'Опора',translation,part,source:{projectId:'part-1',kind:'part',documentId:part.documentId,revision:1},
  }});
  return doc.occurrences.at(-1)!.id;
}
const a=add([10,0,0]),b=add([20,0,0]),c=add([30,0,0]);
const base={origin:[0,0,0] as V3,axis:[0,0,1] as V3};
const hinge:JointSpec={kind:'revolute',base,tip:base,values:{angle:90},limits:{angle:[-90,90]}};
function position(d:CadAssemblyDocument,i:number,expected:V3){
  const actual=d.occurrences[i].transform.translation;
  actual.forEach((v,j)=>assert.ok(Math.abs(v-expected[j])<1e-8,JSON.stringify({actual,expected})));
}
const reopen=(d:CadAssemblyDocument)=>parseCadDocument(serializeCadDocument(d)) as CadAssemblyDocument;
const initial=structuredClone(doc);
const slider:JointSpec={kind:'slider',base:{...base,axis:[1,0,0]},tip:base,values:{distance:5}};
// Insert the downstream link first to stress topological ordering.
editComponent(doc,{op:'attach',parent:b,child:c,spec:slider,asBuilt:true});
position(doc,2,[35,0,0]);
editComponent(doc,{op:'attach',parent:a,child:b,spec:hinge,asBuilt:true});
position(doc,1,[10,10,0]);position(reopen(doc),2,[10,25,0]);
editComponent(doc,{op:'rotate',id:a,axis:'X',degrees:90});
position(doc,2,[10,0,25]);
editComponent(doc,{op:'move',id:a,translation:[0,0,0]});
position(doc,1,[0,0,10]);position(doc,2,[0,0,25]);
const id=doc.mates[1].id;
const saved=structuredClone(doc);
for(const attempt of [
  ()=>editComponent(doc,{op:'adjust',id,spec:{...hinge,values:{angle:91}}}),
  ()=>editComponent(doc,{op:'adjust',id,spec:{...hinge,base:{...base,axis:[0,0,0]}}}),
  ()=>editComponent(doc,{op:'move',id:c,translation:[1,2,3]}),
  ()=>editComponent(doc,{op:'remove',id:a}),
  ()=>editComponent(doc,{op:'attach',parent:c,child:a,spec:hinge,asBuilt:true}),
  ()=>editComponent(doc,{op:'attach',parent:a,child:c,spec:hinge,asBuilt:false}),
]){
  assert.throws(attempt);assert.deepEqual(saved,doc);
}
const bad=structuredClone(doc);
bad.occurrences[1].transform.translation=[0,0,0];
assert.throws(()=>reopen(bad));
editComponent(doc,{op:'suppressJoint',id,suppressed:true});
editComponent(doc,{op:'move',id:b,translation:[0,0,7]});
position(reopen(doc),2,[0,0,22]);
editComponent(doc,{op:'suppressJoint',id,suppressed:false});
position(reopen(doc),2,[0,0,25]);
editComponent(doc,{op:'detach',id});
assert.equal(doc.occurrences[1].fixed,true);
const installation=reopen(initial);
editComponent(installation,{op:'attach',parent:a,child:b,asBuilt:true,
  spec:{kind:'rigid',base,tip:base,values:{},gap:4,clock:90}});
position(reopen(installation),1,[10,10,4]);
const assembly=reopen(initial);
const attach={op:'attach' as const,parent:a,child:b,asBuilt:false};
const rigid:JointSpec={kind:'rigid',base:{...base,anchor:pin},tip:base,values:{}};
for(const invalid of [{origin:[NaN,0,0] as V3},{axis:[Infinity,1,0] as V3}]){
  assert.throws(()=>editComponent(assembly,{...attach,spec:{...rigid,base:{...rigid.base,...invalid}}}),/точку и ось/);
  assert.deepEqual(reopen(assembly),initial);
}
editComponent(assembly,{...attach,spec:rigid});
position(assembly,1,[12,0,0]);
const next=structuredClone(part);
next.constructions![0].values=['8 0 0'];
editComponent(assembly,{op:'refresh',projectId:'part-1',from:1,revision:2,part:next,ids:[a]});
position(reopen(assembly),1,[18,0,0]);
const removed=structuredClone(next);removed.constructions=[];
assert.throws(()=>editComponent(assembly,{op:'refresh',projectId:'part-1',from:2,revision:3,part:removed,ids:[a]}));
position(assembly,1,[18,0,0]);assert.equal(assembly.occurrences[0].source.revision,2);
const q=Math.SQRT1_2;
for(const [kind,values,translation,rotationQuaternion] of [
  ['cylindrical',{distance:-4,angle:90},[10,0,-4],[0,0,q,q]],
  ['screw',{angle:540},[10,0,3],[0,0,1,0]],
  ['planar',{distance:2,side:3,angle:90},[12,3,0],[0,0,q,q]],
  ['slot',{distance:2,angle:90},[12,0,0],[0,0,q,q]],
  ['ball',{tilt:90,swing:90,angle:0},[10,0,0],[.5,.5,-.5,.5]],
] as const){
  const copy=reopen(initial);
  editComponent(copy,{...attach,spec:{kind,base,tip:base,values,...kind==='screw'?{lead:2}:{}}});
  assert.ok(samePose(reopen(copy).occurrences[1].transform,{translation,rotationQuaternion} as CadTransform));
}
const geared=reopen(initial);
editComponent(geared,{...attach,spec:{...hinge,values:{angle:60}}});
const lead=geared.mates[0].id;
const driven:JointSpec={...hinge,drive:{source:lead,input:'angle',output:'angle',per:40,by:-20,phase:5}};
editComponent(geared,{...attach,child:c,spec:driven});
const follower=geared.mates[1].id;
const linked=structuredClone(geared);
assert.throws(()=>editComponent(geared,{op:'detach',id:lead}),/передачу/);
assert.throws(()=>editComponent(geared,{op:'adjust',id:lead,spec:{...driven,drive:{...driven.drive!,source:follower}}}),/Циклическая/);
assert.throws(()=>editComponent(geared,{op:'adjust',id:follower,spec:{...driven,limits:{angle:[0,50]}}}),/пределах/);
assert.deepEqual(geared,linked);
const value=()=>{const j=reopen(geared).mates[1];assert.ok(isJoint(j));return j.parameters.values.angle;};
assert.equal(value(),-25);
editComponent(geared,{op:'adjust',id:lead,spec:{...hinge,values:{angle:-90}}});
assert.equal(value(),50);
const planes=reopen(initial);
const mounted=planes.occurrences[0].part!.constructions![0];
mounted.tool='frame';mounted.values=['2 0 0','0 1 0','-1 0 0'];
editComponent(planes,{...attach,spec:{...rigid,base:{...rigid.base,anchorTool:'frame'}}});
const q90:CadTransform={translation:[12,0,0],rotationQuaternion:[0,0,q,q]};
assert.ok(samePose(reopen(planes).occurrences[1].transform,q90));
const unpinned=createEmptyCadDocument('assembly');
editComponent(unpinned,{op:'add',placement:{name:'A',source:{kind:'part',documentId:part.documentId,projectId:'test',revision:0},translation:[0,0,0]}});
const pinLocal={op:'pinLocal' as const,id:unpinned.occurrences[0].id,projectId:'test',revision:0,part};
assert.throws(()=>editComponent(unpinned,{...pinLocal,revision:1}));
editComponent(unpinned,pinLocal);
const resolved=reopen(unpinned);
assert.equal(resolved.occurrences[0].source.versionId,'local:0');
resolved.occurrences[0].source.projectId='test';
assert.throws(()=>reopen(resolved));
const mixed=reopen(initial);
mixed.occurrences[1].part!.units='inch';
const imported=reopen(mixed);
for(const [parent,child] of [[a,b],[b,c]]){
  assert.throws(()=>editComponent(imported,{...attach,parent,child,spec:hinge}),/единицы измерения/);
  assert.deepEqual(reopen(imported),mixed);
}
editComponent(imported,{...attach,child:c,spec:hinge});
assert.equal(reopen(imported).mates.length,1);
const legacy=reopen(initial);
legacy.mates.push({id:createCadId<CadMateId>('mate'),type:'concentric',parameters:{x:1},occurrenceIds:[a,b],references:[],suppressed:false});
assert.deepEqual(legacy,reopen(legacy));
assert.throws(()=>editComponent(legacy,{...attach,spec:hinge}));
assert.throws(()=>editComponent(legacy,{op:'rotate',id:a,axis:'Y',degrees:51}));
assert.ok(!isJoint(legacy.mates[0]));
const app=new CadApplicationImpl(reopen(initial),{
  recompute:async()=>({ok:true,diagnostics:[],runtimeRevision:'1'}),
  captureReference:async()=>{throw Error('Unexpected capture');},dispose:()=>{},
});
assert.ok((await app.execute({id:'assembly.component',payload:{...attach,asBuilt:true,spec:hinge}})).ok);
position(reopen(app.getDocument() as CadAssemblyDocument),1,[10,10,0]);
await app.undo();
assert.deepEqual(app.getDocument(),initial);
await app.redo();
position(reopen(app.getDocument() as CadAssemblyDocument),1,[10,10,0]);
console.log('PASS 8 assembly joints, chain, signed motion ratio, frame, local pin, refresh, undo/redo, old mate, atomic limits and loops');
