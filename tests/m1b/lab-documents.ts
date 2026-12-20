import assert from 'node:assert/strict';
import { applyDocumentEdit } from '../../src/application/commands/DocumentEdits';
import { createEmptyCadDocument, parseCadDocument, serializeCadDocument, type CadDocument } from '../../src/contracts/document';
import type { CadProjectHost } from '../../src/contracts/application';
import { CadProjectSession } from '../../src/host/CadProjectSession';
import { HostedDraftAccess } from '../../src/host/HostedDraftAccess';
import { MemoryCadRecoveryStore } from '../../src/host/CadRecoveryStore';
import { labParts, labPartSnapshot } from '../../src/host/LabAssemblyParts';
import { LabProjectCopy } from '../../src/host/LabProjectCopy';

const part=createEmptyCadDocument('part');
const project={id:'project-1',moduleKey:'cad',title:'Фланец',scope:'personal',status:'active'};
const verify=async()=>'seat:1';
const request:typeof fetch=async(url,init)=>{
  assert.equal(init?.credentials,'same-origin');
  assert.equal(init?.cache,'no-store');
  if(String(url).endsWith('/preview')) return Response.json({projectId:project.id,moduleKey:'cad',revision:2,document:part});
  return Response.json({items:[
    {...project,id:'restored-drawing',title:'Контур',preview:{descriptor:{}}},
    {...project,id:'restored-assembly',title:'Узел'},
    {...project,id:'assembly',preview:{descriptor:{cadKind:'assembly'}}},
    {...project,id:'drawing',preview:{descriptor:{cadKind:'drawing'}}},
    {...project,id:'other',moduleKey:'three-d',preview:{descriptor:{cadKind:'part'}}},
    {...project,preview:{descriptor:{cadKind:'part'}}},
  ]});
};
const choices=await labParts(verify,request);
assert.deepEqual(choices,[{id:'project-1',title:'Фланец'}]);
const selected=await labPartSnapshot(choices[0],verify,request);
await assert.rejects(labPartSnapshot({...choices[0],id:'wrong'},verify,request),/не подтвердила/);
for(const id of ['..','/api/projects','https://example.invalid','%2e%2e']){
  await assert.rejects(labPartSnapshot({...choices[0],id},verify,async()=>assert.fail('Invalid project path used')),/идентификатор/);
}
let reads=0;
await assert.rejects(labPartSnapshot(choices[0],async()=>{
  if(++reads===2)throw Error('access changed during preview');
  return verify();
},request),/access changed/);
const assembly=createEmptyCadDocument('assembly');
applyDocumentEdit(assembly,{id:'assembly.component',payload:{op:'add',placement:{
  name:selected.title,source:{kind:'part',projectId:selected.id,documentId:selected.part.documentId,revision:selected.revision},
  translation:[1,2,3],part:selected.part,
}}});
selected.part.title='Источник изменён';
const pinned=assembly.occurrences[0];
assert.equal(pinned.part?.title,'Деталь');
assert.equal(pinned.source.revision,2);
applyDocumentEdit(assembly,{id:'assembly.component',payload:{op:'move',id:pinned.id,translation:[10,20,30]}});
const reopened=parseCadDocument(serializeCadDocument(assembly));
assert.deepEqual(reopened,assembly);
assert.deepEqual(pinned.transform.translation,[10,20,30]);
assert.throws(()=>serializeCadDocument({...assembly,occurrences:[{...pinned,part:createEmptyCadDocument('part')}]}),/не соответствует/);
applyDocumentEdit(assembly,{id:'assembly.component',payload:{op:'remove',id:pinned.id}});
assert.equal(assembly.occurrences.length,0);

let actor='seat:1';
let revision=1;
let document:CadDocument=createEmptyCadDocument('drawing');
const puts:Parameters<CadProjectHost['save']>[0][]=[];
const snapshots:number[]=[];
const host:CadProjectHost={
  load:async()=>({document,revision}),
  async save(input){
    puts.push(input);
    if(puts.length===1)throw Error('lost response');
    assert.equal(input.baseRevision,revision);
    document=structuredClone(input.document);
    return {revision:++revision};
  },
  async saveSnapshot(input){snapshots.push(input.sourceRevision);},
};
let mode:'kompas'|'fusion'='fusion';
const session=new CadProjectSession({host,projectKey:'project',hosted:new HostedDraftAccess(async()=>actor),
  recovery:new MemoryCadRecoveryStore(),editor:()=>mode,renderPreview:async()=>'data:image/png;base64,abc'});
await session.open();
const drawing=structuredClone(document);
drawing.sheets[0].name='Общий вид';
await assert.rejects(session.save(drawing),/lost response/);
mode='kompas';
await session.save(drawing);
assert.deepEqual(puts[0],puts[1]);
assert.equal(puts[1].document.metadata.cadEditor,'fusion');
assert.deepEqual(drawing.metadata,{});
await new Promise(resolve=>setTimeout(resolve,0));
assert.deepEqual(snapshots,[2]);
const next=(await session.open()).document;
assert.equal(next.kind,'drawing');
assert.equal(next.sheets[0].name,'Общий вид');
next.sheets[0].name='Изменено после открытия';
await session.save(next);
assert.equal((await session.open()).document.metadata.cadEditor,'kompas');
actor='seat:2';
await assert.rejects(session.save(next),/подтвердить сеанс/);
assert.equal(puts.length,3);

const copy=new LabProjectCopy();
const copied:RequestInit[]=[];
const post:typeof fetch=async (url,init)=>{
  assert.equal(url,'/api/projects');
  assert.equal(init?.method,'POST');
  copied.push(init!);
  if(copied.length===1)throw Error('lost');
  return Response.json({created:false,project:{...project,id:'copy'}});
};
const fragment=createEmptyCadDocument('fragment');
await assert.rejects(copy.create(fragment,'Контур','vassalite',verify,post),/lost/);
const result=await copy.create(fragment,'Контур','vassalite',verify,post);
assert.equal(result.projectId,'copy');
assert.equal(result.document.kind,'drawing');
assert.equal(result.document.metadata.cadEditor,'kompas');
assert.deepEqual(copied[0],copied[1]);
assert.equal(JSON.parse(String(copied[0].body)).cadKind,'drawing');
await copy.create(fragment,'Контур','vassalite',verify,post);
assert.notDeepEqual(copied[2].headers,copied[1].headers);
await assert.rejects(copy.create(fragment,'Тест','kompas',async()=>{throw Error('revoked');},post),/revoked/);
assert.equal(copied.length,3);
