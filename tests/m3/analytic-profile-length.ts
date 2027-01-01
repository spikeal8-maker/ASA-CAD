import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {profileMass} from '../../src/application/ProfileMass';
import {curveLength,exactCurve} from '../../src/application/ExactSketchCurve';
import {fixture} from './reference-fixture';
import {measureSolidEdge} from '../../src/runtime/OpenCascadeMeasure';

const close=(v:number,target:number)=>assert.ok(Math.abs(v-target)<1e-8,v+' ≠ '+target);
for(const h of [10,20,50,100]){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await t.run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',segments:12,
      points:[[0,0],[5,h],[10,0]]}});
    await t.run({id:'sketch.line',payload:{sketchId,from:[10,0],to:[0,0]}});
    // Integrate sqrt(100 + (2h)^2 (1-2t)^2) in closed form.
    const expected=Math.hypot(10,2*h)/2+25*Math.asinh(h/5)/h;
    const profile=profileMass(t.doc().sketches[0]);
    close(profile.perimeter-10,expected);
    close(profile.area,10*h/3);
    await t.run({id:'feature.extrude',payload:{sketchId,distance:10}});
    await t.build(100*h/3);
    const m=measureSolidEdge(t.view(),{point:[5,h/2,10]});
    close(m.length,expected);
    await t.app.replaceDocument(parseCadDocument(t.save()));
    await t.build(100*h/3);
    close(measureSolidEdge(t.view(),{signature:m.signature}).length,expected);
  }finally{t.app.dispose();}
}

// A quarter circle is a rational quadratic with one weight sqrt(1/2).
close(curveLength(exactCurve({mode:'sketch.conic',points:[[10,0],[0,10],[10,10]],size:Math.SQRT2-1})),5*Math.PI);
console.log('PASS analytic lengths: steep parabolas, profile perimeter and rational quarter circle');
