import assert from 'node:assert/strict';
import {bearing,delta,thinStop} from './stop-fixture';
import {serializeCadDocument,parseCadDocument} from '../../src/contracts/document';
import {availableDrives,positionAt} from '../../src/application/InspectionPositions';
import {PlaneGCSSketchSolverRuntime} from '../../src';
import {inspectAssembly} from '../../src/runtime/AssemblyInspection';
import {box,fixture,source,near} from './reference-fixture';

const t=fixture();
try{
  await t.run(source(box()));await t.build();
  const doc=await thinStop(),before=serializeCadDocument(doc);
  assert.equal(parseCadDocument(before).kind,'assembly');
  for(const direction of [1,-1]){
    const travel={id:availableDrives(doc)[0].joint.id,axis:'angle' as const,
      from:direction>0?0:80,to:direction>0?80:0,steps:1};
    const result=await inspectAssembly(t.view().oc,()=>new PlaneGCSSketchSolverRuntime(),doc,
      {travel,clearance:0,includeHidden:true},positionAt(doc,travel));
    const first=result.frames.find(f=>f.pairs.length);
    assert.ok(result.hinge&&!result.hinge.incomplete);
    assert.ok(first&&first.at!==undefined);
    near(first.at,bearing-direction*delta);
    assert.ok(result.frames.some(f=>f.pairs.some(p=>p.volume>0)));
    assert.ok(!result.frames[0].pairs.length&&!result.frames.at(-1)!.pairs.length);
    console.log('PASS rotary contact',first.at,'vs',bearing-direction*delta,'one interval;',result.hinge);
  }
  assert.equal(serializeCadDocument(doc),before);
}finally{t.app.dispose();}
