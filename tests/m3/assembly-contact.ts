import assert from 'node:assert/strict';
import {parseCadDocument,serializeCadDocument,PlaneGCSSketchSolverRuntime,createEmptyCadDocument} from '../../src';
import {editComponent} from '../../src/application/commands/AssemblyComponent';
import {availableDrives,positionAt} from '../../src/application/InspectionPositions';
import type {CadAssemblyDocument} from '../../src/contracts/document';
import type {Travel} from '../../src/contracts/assemblyInspection';
import {inspectAssembly} from '../../src/runtime/AssemblyInspection';
import {box,fixture,near,source} from './reference-fixture';
import {insertStop,sleeveAssembly} from './contact-sample';

const t=fixture();
const tube=await sleeveAssembly();
const saved=serializeCadDocument(tube);
const doc=parseCadDocument(saved) as CadAssemblyDocument;
await t.run(source(box()));await t.build();
const {oc}=t.view();
const scan=(d:CadAssemblyDocument,travel?:Travel,clearance=0,includeHidden=true)=>
  inspectAssembly(oc,()=>new PlaneGCSSketchSolverRuntime(),d,{clearance,includeHidden,travel},positionAt(d,travel));
try{
  const path:Travel={id:doc.mates[0].id,axis:'distance',from:-24,to:24,steps:24};
  assert.equal((await scan(doc)).frames[0].pairs.length,0);
  const gap=(await scan(doc,undefined,4)).frames[0].pairs[0];
  near(gap.volume,0);near(gap.gap,4);
  const coarse=await scan(doc,{...path,steps:1});
  assert.equal(coarse.frames.filter(f=>f.pairs.some(p=>p.volume>0)).length,2);
  const {frames}=await scan(doc,path);
  assert.ok(!frames[0].pairs.length&&!frames.at(-1)!.pairs.length);
  for(const f of frames){
    const x=Math.abs(f.at!);
    if(x===4){near(f.pairs[0].volume,0);near(f.pairs[0].gap,0);}
    else if(x>4&&x<21)assert.ok(f.pairs[0].volume>0);
    else assert.equal(f.pairs.length,0);
  }
  assert.equal(serializeCadDocument(doc),saved);
  const reversed=await scan(doc,{...path,from:24,to:-24});
  near(reversed.frames[3].pairs[0].volume,frames[3].pairs[0].volume);
  await assert.rejects(scan(doc,{...path,to:25}),/предел/);
  assert.equal(saved,serializeCadDocument(doc));
  console.log('PASS 25 positions, internal tangency, bore clearance 4, both directions, limits, original pose and revision');
  doc.occurrences[0].visible=false;
  await assert.rejects(scan(doc,undefined,0,false),/две детали/);
  assert.equal((await scan(doc,undefined,4)).count,2);
  doc.occurrences[0].suppressed=true;
  await assert.rejects(scan(doc),/две детали/);
  const copy=structuredClone(tube);
  delete copy.occurrences[1].part;
  await assert.rejects(scan(copy),/закрепите/);

  const full=structuredClone(tube);
  const large=t.doc();
  full.occurrences[0].part=large;
  full.occurrences[0].source.documentId=large.documentId;
  const contained=(await scan(full)).frames[0].pairs[0];
  near(contained.volume,Math.PI*36*10);
  const slim=fixture();
  try{
    await slim.run(source(box(.5,10,7)));await slim.build(200);
    full.occurrences[0].part=slim.doc();
    full.occurrences[0].source.documentId=slim.doc().documentId;
    const sampled=await scan(full,{...path,steps:1});
    const center=sampled.frames.find(f=>Math.abs(f.at!-7)<1e-6);
    assert.ok(center&&center.pairs[0].volume>0);
  }finally{slim.app.dispose();}
  console.log('PASS overlap inside a box, hidden and suppressed parts, missing revision, extra position at a narrow barrier');
  const loop=createEmptyCadDocument('assembly');
  editComponent(loop,{op:'exampleLoop'});
  const drivers=availableDrives(loop);
  assert.equal(drivers.length,1);
  const travel:Travel={id:drivers[0].joint.id,axis:'angle',from:15,to:110,steps:5};
  const data=await scan(loop,travel);
  assert.equal(data.count,4);
  assert.notDeepEqual(data.frames[0].poses,data.frames.at(-1)!.poses);
  assert.ok(data.frames.every(f=>f.pairs.every(p=>!p.volume)));
  await insertStop(loop);
  const old=serializeCadDocument(loop);
  const sweep=await scan(loop,{...travel,from:30,to:150,steps:12});
  assert.equal(serializeCadDocument(loop),old);
  assert.ok(!sweep.frames[0].pairs.length&&!sweep.frames.at(-1)!.pairs.length);
  const impact=sweep.frames.find(f=>f.at===90)!.pairs[0];
  assert.deepEqual([impact.a,impact.b],[1,4]);near(impact.volume,48);
  console.log('PASS rotating four-bar, crank against a 4×4×3 stop, 48 mm³ at 90°, both endpoints free');
}finally{t.app.dispose();}
