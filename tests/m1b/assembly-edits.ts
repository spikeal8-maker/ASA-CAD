import assert from 'node:assert/strict';
import { CadApplicationImpl } from '../../src/application/CadApplicationImpl';
import { editComponent } from '../../src/application/commands/AssemblyComponent';
import type { ComponentEdit } from '../../src/contracts/commands';
import { createEmptyCadDocument, parseCadDocument, serializeCadDocument, type CadAssemblyDocument } from '../../src/contracts/document';
import { checkAssemblyDraftSize } from '../../src/host/AsaLabCadProjectHost';
import { checkComponentRevision, checkpointComponentUpdate } from '../../src/host/LabAssemblyRevisions';

const original=createEmptyCadDocument('part');
const projectId='part-1',source={kind:'part' as const,projectId,documentId:original.documentId,revision:3};
const assembly=createEmptyCadDocument('assembly');
editComponent(assembly,{op:'add',placement:{name:'Опора',source,part:original,translation:[8,9,10]}});
const item=assembly.occurrences[0],id=item.id;
editComponent(assembly,{op:'rotate',id,axis:'X',degrees:90});
editComponent(assembly,{op:'rotate',id,axis:'Z',degrees:90});
item.transform.rotationQuaternion.forEach(q=>assert.ok(Math.abs(q-.5)<1e-10));
assert.deepEqual(item.transform.translation,[8,9,10]);
editComponent(assembly,{op:'duplicate',id,translation:[30,31,32]});
const second=assembly.occurrences[1];
assert.notEqual(second.id,id);
assert.notEqual(second.part,item.part);
assert.notEqual(second.source,item.source);
assert.deepEqual(second.transform.rotationQuaternion,item.transform.rotationQuaternion);
editComponent(assembly,{op:'visibility',id:second.id,visible:false});
assert.equal(item.visible,true);
const next=structuredClone(original);
next.metadata.color='#224466';
const refresh:ComponentEdit={op:'refresh',ids:[id,second.id],projectId,from:3,revision:5,part:next};
const copy=structuredClone(assembly);
for (const bad of [
  {...refresh,projectId:'wrong'},
  {...refresh,ids:[id,id]},
  {...refresh,from:5},
  {...refresh,revision:2},
  {...refresh,part:createEmptyCadDocument('part')},
  {...refresh,ids:[id,'missing' as typeof id]},
  {op:'rotate' as const,id,axis:'Z' as const,degrees:Infinity},
  {op:'duplicate' as const,id,translation:[0,NaN,0] as const},
]){
  assert.throws(()=>editComponent(assembly,bad));
  assert.deepEqual(assembly,copy);
}
const app=new CadApplicationImpl(assembly,{
  recompute:async()=>({ok:true,diagnostics:[],runtimeRevision:'1'}),
  captureReference:async()=>{throw Error('Unexpected capture');},
  dispose:()=>{},
});
assert.equal((await app.execute({id:'assembly.component',payload:refresh})).ok,true);
const updated=parseCadDocument(serializeCadDocument(app.getDocument())) as CadAssemblyDocument;
assert.deepEqual(updated.occurrences.map(o=>o.source.revision),[5,5]);
assert.deepEqual(updated.occurrences.map(o=>o.transform),copy.occurrences.map(o=>o.transform));
assert.deepEqual(updated.occurrences.map(o=>o.visible),[true,false]);
assert.deepEqual(updated.occurrences.map(o=>o.part),[next,next]);
assert.equal((await app.undo()).ok,true);
assert.deepEqual(app.getDocument(),copy);
assert.equal((await app.redo()).ok,true);
assert.deepEqual(app.getDocument(),updated);
app.dispose();
editComponent(updated,{op:'resetRotation',id});
assert.deepEqual(updated.occurrences[0].transform.rotationQuaternion,[0,0,0,1]);
const one=structuredClone(assembly);
editComponent(one,{...refresh,ids:[id]});
assert.deepEqual(one.occurrences.map(o=>o.source.revision),[5,3]);
assert.throws(()=>editComponent(one,{...refresh,ids:[second.id,id]}));
assert.deepEqual(one.occurrences.map(o=>o.source.revision),[5,3]);

// Include the complete UTF-8 save body, even when an otherwise valid single
// part can only fit once. Do not count an independent checkpoint against it.
const large=structuredClone(assembly);
large.occurrences.length=1;
large.occurrences[0].part!.metadata.note='Я'.repeat(2100000);
checkAssemblyDraftSize(large);
const larger=structuredClone(large);
editComponent(larger,{op:'duplicate',id,translation:[0,0,0]});
assert.throws(()=>checkAssemblyDraftSize(larger),/8 МиБ/);
assert.equal(large.occurrences.length,1);

const choice={id:projectId,title:'Опора',scope:'personal',status:'active',moduleKey:'cad'};
const verify=async()=>'actor';
let failure='',posts=0,downloads=0;
const request:typeof fetch=async(url,init)=>{
  assert.equal(init?.cache,'no-store');
  assert.equal(init?.credentials,'same-origin');
  if(String(url).startsWith('/api/projects?'))return Response.json({items:failure==='absent'?[]:[choice]});
  if(url==='/api/projects/'+projectId+'/preview'){
    downloads++;
    if(failure==='denied')return new Response(null,{status:403});
    return Response.json({projectId,moduleKey:'cad',revision:failure==='raced'&&posts?6:5,
      document:failure==='wrong'?createEmptyCadDocument('part'):next});
  }
  if(url==='/api/projects/assembly-1/preview')return Response.json({projectId:'assembly-1',moduleKey:'cad',
    revision:failure==='conflict'&&posts?9:8,document:assembly});
  assert.equal(url,'/api/projects/assembly-1/checkpoints');
  assert.equal(init?.method,'POST');assert.match(JSON.parse(String(init?.body)).label,/3 до 5/);
  posts++;
  if(failure==='checkpoint')return new Response(null,{status:403});
  return Response.json({version:{versionNo:7,id:'saved',projectId:failure==='other'?'other':'assembly-1'}});
};
const candidate=await checkComponentRevision(item,verify,request);
const input={candidate,projectId:'assembly-1',pin:item,document:assembly,verify,current:()=>failure!=='stale'};
assert.equal(await checkpointComponentUpdate(input,request),7);
assert.equal(posts,1);
for(failure of ['absent','denied','wrong','checkpoint','other','raced','conflict','stale']){
  posts=downloads=0;
  await assert.rejects(checkpointComponentUpdate(input,request));
  if(failure==='absent'||failure==='stale')assert.equal(downloads,0);
  if(['absent','denied','wrong','stale'].includes(failure))assert.equal(posts,0);
  assert.deepEqual(assembly,copy);
}
failure='';posts=0;
await assert.rejects(checkpointComponentUpdate({...input,verify:async()=>{
  if(posts)throw Error('revoked');
  return verify();
}},request),/revoked/);
assert.deepEqual(assembly,copy);
console.log('PASS assembly transforms, group and single revision updates, checkpoint guards, undo, reopen and size budget');
