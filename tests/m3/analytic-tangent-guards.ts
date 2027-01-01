import assert from 'node:assert/strict';
import {parseCadDocument,type CadPartDocument,type CadSketchId,type CadSketchEntityId} from '../../src';
import {buildSketchOverlayModel} from '../../src/web/viewport/SketchOverlayModel';
import {fixture} from './reference-fixture';

const t=fixture(),{doc,run,app,save}=t;
try{
  const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',segments:12,
    points:[[0,0],[5,10],[10,0]]}});
  const curve=doc().sketches[0].curves![0];
  const auxiliary=parseCadDocument(save()) as CadPartDocument;
  await run({id:'sketch.change',payload:{sketchId,mode:'sketch.patternGrid',entityIds:curve.outputs,copy:true,
    anchor:[0,0],picks:[],values:{cols:2,rows:1,dx:20,dy:0}}});
  const first=await run({id:'sketch.line',payload:{sketchId,from:[0,-10],to:[0,10]}}) as CadSketchEntityId;
  const second=await run({id:'sketch.line',payload:{sketchId,from:[0,10],to:[10,0]}}) as CadSketchEntityId;
  const circle=await run({id:'sketch.circle',payload:{sketchId,center:[0,15],diameter:2}}) as CadSketchEntityId;
  await app.replaceDocument(parseCadDocument(save()));
  const sketch=doc().sketches[0],overlay=buildSketchOverlayModel(sketch)!;
  assert.ok(!overlay.spans?.has(first)&&!overlay.spans?.has(second));
  const before=save();
  for(const id of [curve.outputs[0],sketch.patterns![0].copies[0]]){
    assert.ok(overlay.spans?.has(id));
    // The first solver chord has slope 11/6; the analytic endpoint has
    // slope 2. A line-based contact here would create the wrong tangent.
    for(const mode of ['sketch.arcTangent','sketch.circleTan2','sketch.circleTan3'] as const){
      const lines=mode==='sketch.arcTangent'?[id]:mode==='sketch.circleTan2'?[first,id]:[first,id,second];
      const result=await app.execute({id:'sketch.shape',payload:{sketchId,mode,lines,size:2,
        points:mode==='sketch.circleTan3'?[[0,2],[2,0],[5,5]]:[[0,0],[-5,0]]}});
      assert.equal(result.ok,false);assert.match(result.error?.message??'',/прямой отрезок/);
      assert.equal(save(),before);
    }
    const tangent=await app.execute({id:'constraint.tangent',payload:{sketchId,aEntityId:id,bEntityId:circle}});
    assert.equal(tangent.ok,false);assert.match(tangent.error?.message??'',/прямой отрезок/);
    assert.equal(save(),before);
  }
  await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.arcTangent',points:[[0,-10],[2,-12]],lines:[first]}});

  for(const line of auxiliary.sketches[0].entities)line.data.construction=true;
  await app.replaceDocument(auxiliary);
  await run({id:'sketch.line',payload:{sketchId,from:[0,8],to:[10,8]}});
  const valid=save();
  const mixed=await app.execute({id:'sketch.construction',payload:{sketchId,entityId:curve.outputs[0]}});
  assert.equal(mixed.ok,false);
  assert.equal(save(),valid);
  console.log('PASS tangent guards on source and instance, straight support, uniform construction mode');
}finally{app.dispose();}
