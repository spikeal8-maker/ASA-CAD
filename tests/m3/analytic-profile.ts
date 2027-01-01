import assert from 'node:assert/strict';
import './analytic-pattern-transforms';
import './analytic-tangent-guards';
import './analytic-profile-length';
import './analytic-profile-faces';
import {parseCadDocument,type CadPoint2 as P,type CadSketchId} from '../../src';
import {profileMass} from '../../src/application/ProfileMass';
import {analyzePrismProfiles,buildPrismProfiles} from '../../src/application/SketchProfile';
import type {CurveMode} from '../../src/contracts/sketchCurves';
import {fixture,near,evidence} from './reference-fixture';
import {change} from './curve-control-sample';
import {traces,throughStep,type View} from './analytic-profile-topology';
import {patternedEllipse,joined,revolved,mirroredCut} from './analytic-profile-operations';

// Independent envelopes with endpoints [0,0] and [10,0]. A quadratic
// Bézier has y=20t(1-t); a quarter circle gives the segment area pi*r²/4-r²/2.
// Each Catmull–Rom half integrates 25 t (1/2+2t-3t²/2)² dt.
const rho=Math.SQRT2-1;
async function plate(mode:CurveMode,segments:number){
  const t=fixture(),{doc,run,app,save}=t;
  const conic=mode==='sketch.conic',fit=mode==='sketch.spline';
  const area=conic?25*Math.PI-50:fit?355/12:100/3;
  const height=conic?Math.sqrt(100)-Math.sqrt(50):5;
  const points:P[]=conic?[[10,0],[0,10],[10,10]]:[[0,0],[5,fit?5:10],[10,0]];
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    // Traverse the curve backwards. Its chord IDs must survive the reversal.
    await run({id:'sketch.line',payload:{sketchId,from:points[0],to:conic?points[1]:points[2]}});
    await run({id:'sketch.shape',payload:{sketchId,mode,points,segments,...conic&&{size:rho}}});
    await run({id:'feature.extrude',payload:{sketchId,distance:6}});
    await t.build(area*6);
    const c=doc().sketches[0].curves![0],before=save();
    assert.equal(c.outputs.length,segments);
    function check(v:View){
      const curves=traces(v,6);
      assert.equal(curves.length,2);
      for(const q of curves){
        assert.equal(q.degree,fit?3:2);
        assert.deepEqual(q.mult,fit?[4,2,4]:[3,3]);
        if(fit)near(q.knots[1],(q.knots[0]+q.knots[2])/2);
        if(conic)near(q.weights[1]/q.weights[0],Math.SQRT1_2);
        if(conic)near((q.at[2][0]+q.at[2][1]-10)/Math.SQRT2,height);
        else{near(q.at[2][0],5);near(q.at[2][1],height);}
      }
    }
    check(t.view());
    if(segments===12){
      evidence('exact-'+mode,before);
      throughStep(t.view(),area*6,mode,check);
    }
    await app.replaceDocument(parseCadDocument(before));
    await t.build(area*6);check(t.view());
    assert.ok(await change(t,conic?{points,size:.5}:{points:[points[0],[5,2*points[1][1]],points[2]]}));
    const resized=conic?100/3:area*2;
    await t.build(resized*6);
    assert.deepEqual(doc().sketches[0].curves![0].outputs,c.outputs);
    assert.ok((await app.undo()).ok);
    assert.equal(save(),before);
    await t.build(area*6);
    near(profileMass(doc().sketches[0]).area,area);
    console.log(mode,segments,area*6,'mm³');
  }finally{app.dispose();}
}

async function thinMargin(){
  const t=fixture(),{doc,run,app}=t;
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',segments:12,
      points:[[0,0],[5,10],[10,0]]}});
    await run({id:'sketch.line',payload:{sketchId,from:[10,0],to:[0,0]}});
    // Inside the analytic profile but outside the solver polygon.
    const x=55/12;
    await run({id:'sketch.circle',payload:{sketchId,center:[x,4.95],diameter:.01}});
    const s=doc().sketches[0],regions=buildPrismProfiles(s);
    assert.equal(regions.length,1);assert.equal(regions[0].holes.length,1);
    const copy=structuredClone(s),hole=copy.entities.at(-1)!;
    assert.ok(hole.type==='circle');
    hole.data.center=[x,x*(10-x)/5];
    assert.equal(analyzePrismProfiles(copy).ok,false);
    await run({id:'feature.extrude',payload:{sketchId,distance:6}});
    await t.build(200-6*Math.PI*.005**2);
  }finally{app.dispose();}
}
async function quintic(){
  const t=fixture(),{doc,run,app,save}=t;
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    // Greville abscissae scaled by 15 imply x(t)=15t. Integrating a
    // clamped quintic basis gives (k[i+6]-k[i])/6 for each ordinate.
    const points:P[]=[[0,0],[1,3],[3,8],[6,2],[9,9],[12,1],[14,4],[15,0]];
    const area=15*(2+8+2+9+1+8/3)/6;
    await run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',segments:12,points}});
    await run({id:'sketch.line',payload:{sketchId,from:[15,0],to:[0,0]}});
    await run({id:'feature.extrude',payload:{sketchId,distance:8}});
    await app.replaceDocument(parseCadDocument(save()));
    await t.build(8*area);
    const s=doc().sketches[0];
    near(profileMass(s).area,area);
    const curves=traces(t.view(),6);
    assert.equal(curves.length,2);
    for(const q of curves){
      assert.equal(q.degree,5);assert.deepEqual(q.mult,[6,1,1,6]);
      near(q.knots[1],1/3);near(q.knots[2],2/3);
      for(let i=1;i<=3;i++){
        const chord=s.entities[i*3-1];
        assert.ok(chord.type==='line');near(q.at[i][0],i*15/4);near(q.at[i][1],chord.data.to[1]);
      }
    }
  }finally{app.dispose();}
}
async function auxiliarySpline(){
  const t=fixture();
  try{
    const sketchId=await t.run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await t.run({id:'sketch.shape',payload:{sketchId,mode:'sketch.controlSpline',points:[[0,0],[4,2],[8,0]]}});
    await t.run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:20}});
    const s=structuredClone(t.doc().sketches[0]);
    for(const entity of s.entities)if(entity.type==='line')entity.data.construction=true;
    near(buildPrismProfiles(s)[0].area,100*Math.PI);
    s.entities[0].data.construction=false;
    assert.equal(analyzePrismProfiles(s).ok,false);
  }finally{t.app.dispose();}
}
await quintic();await auxiliarySpline();await mirroredCut();await thinMargin();await patternedEllipse();await joined();await revolved();
for(const mode of ['sketch.controlSpline','sketch.spline','sketch.conic'] as const){
  for(const segments of [12,96])await plate(mode,segments);
}
console.log('PASS analytic profile volumes, STEP, real edges, knots, weights, reversed traversal, reopen, resize and undo');
