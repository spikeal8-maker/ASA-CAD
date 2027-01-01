import assert from 'node:assert/strict';
import {parseCadDocument,type CadSketchId} from '../../src';
import {measureSolidFace} from '../../src/runtime/OpenCascadeMeasure';
import {profileMass} from '../../src/application/ProfileMass';
import {curvePlate} from './curve-control-sample';
import {fixture,near} from './reference-fixture';

for(const mode of ['sketch.spline','sketch.controlSpline','sketch.conic'] as const){
  const t=fixture(await curvePlate(mode));
  try{
    await t.build();
    const {area,x,y}=profileMass(t.doc().sketches[0]);
    const point=[0,-5,10] as const;
    const m=measureSolidFace(t.view(),{point});
    near(m.area,area);
    near(measureSolidFace(t.view(),{signature:m.signature}).area,area);
    near(m.signature.centroid[0],x);
    near(m.signature.centroid[1],y);
    const support=await t.app.captureReference(t.pick(point,'face'));
    const sketchId=await t.run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await t.run({id:'sketch.circle',payload:{sketchId,center:[0,-5],diameter:2}});
    await t.run({id:'feature.cutExtrude',payload:{sketchId,end:'blind',distance:2,anchor:'support'}});
    await t.build(area*10-2*Math.PI);
    const featureId=t.doc().features[0].id;
    const original=t.save();
    await t.run({id:'feature.editParameter',payload:{featureId,values:{distance:12}}});
    await t.build(area*12-2*Math.PI);
    const edited=t.save();
    assert.ok((await t.app.undo()).ok);
    assert.equal(t.save(),original);
    await t.app.replaceDocument(parseCadDocument(edited));
    await t.build(area*12-2*Math.PI);
    near(measureSolidFace(t.view(),{point:[10,-5,12]}).area,area-Math.PI);
  }finally{t.app.dispose();}
}
console.log('PASS spline and conic face area, centroid, attached blind hole, height change, undo and reopen');
