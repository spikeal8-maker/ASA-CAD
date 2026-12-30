import assert from 'node:assert/strict';
import {parseCadDocument} from '../../src';
import {stockProfile} from '../../src/application/commands/ProfileReferences';
import {fixture,near} from './reference-fixture';
import {shapeVolume} from '../../src/runtime/ShapeAnalysis';
import type {CadSketchId} from '../../src/contracts/ids';

const plane=(z:number)=>['0 0 '+z+'; -0.2 0 1','0'];
for(const circle of [false,true]){
  const {run,app,save,build,doc,core,view}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    if(circle)await run({id:'sketch.circle',payload:{sketchId,center:[0,0],diameter:20}});
    else await run({id:'sketch.rectangle',payload:{sketchId,origin:[-10,-10],width:20,height:20}});
    await run({id:'sketch.finish',payload:{sketchId}});
    const datum=(tool:string,name:string,values:string[])=>run({id:'feature.construction',payload:{op:'create',tool,name,values}});
    const endPlane=await datum('plane','Крышка',plane(10));
    const point=await datum('point','Упор',['1 0 21']);
    const area=circle?Math.PI*100:400;
    const standard={sketchId,distance:10,backDistance:3};
    await run({id:'feature.extrude',payload:standard});
    await build(area*13);
    const stock=stockProfile(doc(),doc().features[0].parameters)!;
    near(stock.size[2],13);near(stock.center[2],3.5);
    const editId=doc().features[0].id;
    const params={...standard,editId};
    await run({id:'feature.extrude',payload:{...params,endPlane}});
    await build(area*13);
    near(core.getLastAnalysis()!.bounds.maxZ,12);
    assert.ok(!stockProfile(doc(),doc().features[0].parameters));
    await app.replaceDocument(parseCadDocument(save()));
    await build(area*13);
    const item=doc().constructions![0];
    await run({id:'feature.construction',payload:{op:'edit',item:{...item,values:plane(15)}}});
    await build(area*18);
    near(core.getLastAnalysis()!.bounds.maxZ,17);
    const saved=save();
    assert.equal((await app.execute({id:'feature.construction',payload:{op:'delete',id:item.id}})).ok,false);
    assert.equal(save(),saved);
    await run({id:'feature.extrude',payload:{...params,endPlane,slopeU:.5,slopeV:.3}});
    await build();
    const shape=view();
    const ideal=area*(3+15/.9);
    // An oblique circular prism uses a BSpline side in OpenCascade. Check
    // both integrators against the analytic volume within one part per million.
    for(const mode of [true,false])assert.ok(Math.abs(shapeVolume(shape.oc,shape.shape,mode)/ideal-1)<1e-6);
    await run({id:'feature.extrude',payload:{...params,endPlane:point}});
    await build(area*24);
    await run({id:'feature.extrude',payload:{...params,reverse:true}});
    await build(area*13);
    near(stockProfile(doc(),doc().features[0].parameters)!.center[2],-3.5);
    await run({id:'feature.offsetFace',payload:{target:editId,axis:2,side:1,offset:2}});
    await build(area*15);
    near(Number(doc().features[0].parameters.backDistance),5);
    near(stockProfile(doc(),doc().features[0].parameters)!.center[2],-2.5);
    console.log('PASS OCC',circle?'circle':'square','10+3, inclined plane 10 → 15, slope, stop at point, reversed sides');
  }finally{app.dispose();}
}
