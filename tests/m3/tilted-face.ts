import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {fixture} from './reference-fixture';
import type {V3} from '../../src/contracts/spatial';
import type {CadSketchId} from '../../src/contracts/ids';

for(const z of [20,4,8]){
  const {run,app,save,build,pick,doc}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XZ'}}) as CadSketchId;
    const points=[[-20,0],[20,0],[20,14],[0,10],[0,z],[-20,z],[-20,0]] as const;
    for(let i=1;i<points.length;i++)await run({id:'sketch.line',payload:{sketchId,from:points[i-1],to:points[i]}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:20,symmetric:true}});
    await build((z+12)*400);
    const from:V3=[-10,0,z],to:V3=[10,0,12];
    const request=(p:V3)=>({...pick(p,'face'),semanticRole:'direct-replace'});
    const result=await app.executeReferenced([from,to].map(request),references=>({
      id:'feature.editFaces',payload:{references,operation:'replace'},
    }));
    assert.ok(result.ok,result.error?.message);
    await build(8000);
    assert.equal(doc().features.at(-1)?.type,'edit-faces');
    const saved=save();
    assert.ok((await app.undo()).ok);
    await build((z+12)*400);
    assert.ok((await app.redo()).ok);
    await app.replaceDocument(parseCadDocument(saved));
    await build(8000);
    console.log('PASS OCC tilted plane 1:5 · z',z,'→ 6..10 mm · 8000 mm³, undo/redo and reopen');
  }finally{app.dispose();}
}

for(const z of [15,4,8]){
  const {run,app,save,build,pick,doc}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XZ'}}) as CadSketchId;
    const pts=[[-8,6],[-8,-5],[8,-5],[8,z],[0,z],[0,10]] as const;
    for(let i=1;i<pts.length;i++)await run({id:'sketch.line',payload:{sketchId,from:pts[i-1],to:pts[i]}});
    await run({id:'sketch.arc',payload:{sketchId,center:[0,0],start:[0,10],end:[-8,6]}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:20,symmetric:true}});
    const strip=0.5*(48+100*Math.asin(.8));
    await build((80+8*z+strip)*20);
    const request=(p:V3)=>({...pick(p,'face'),semanticRole:'direct-replace'});
    const result=await app.executeReferenced([request([4,0,z]),request([-6,0,8])],references=>({
      id:'feature.editFaces',payload:{references,operation:'replace'},
    }));
    assert.ok(result.ok,result.error?.message);
    const expected=(80+2*strip)*20;
    await build(expected);
    assert.equal(doc().stableReferences.at(-1)?.locator.surf,'cylinder');
    const saved=save();
    assert.ok((await app.undo()).ok);
    await build((80+8*z+strip)*20);
    await app.replaceDocument(parseCadDocument(saved));
    await build(expected);
    console.log('PASS OCC replace by R10 · z',z,'→ 6..10 mm ·',expected,'mm³ and reopen');
  }finally{app.dispose();}
}
