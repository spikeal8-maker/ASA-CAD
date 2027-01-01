import assert from 'node:assert/strict';
import {parseCadDocument,type CadPartDocument,type CadSketchId,type CadSketchEntityId} from '../../src';
import {boss} from './dependent-history-sample';
import {fixture} from './reference-fixture';

// Two blind holes in the left boss, C0.6 on the first rim, a full-depth
// obround slot and a counterbored through hole in the right boss.
export const mountingVolume=(depth=6)=>96*48*8+24*20*(12+9)-8*(60+9*Math.PI)
  -Math.PI*(2*2.5**2*depth+2.5*.6**2+.6**3/3+9*17+(36-9)*2);

export async function mountingPlate(){
  const {app,save,run,build,doc,pick}=fixture();
  const faceSketch=async(x:number,z:number)=>{
    await build();
    const support=await app.captureReference(pick([x,0,z],'face'));
    return await run({id:'sketch.create',payload:{support}}) as CadSketchId;
  };
  try{
    await run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
    await run(boss(-26,24,20));
    let sketchId=await faceSketch(-26,20);
    const seed=await run({id:'sketch.circle',payload:{sketchId,center:[-31,0],diameter:5}}) as CadSketchEntityId;
    await run({id:'sketch.change',payload:{sketchId,mode:'sketch.patternGrid',entityIds:[seed],copy:true,
      anchor:[0,0],picks:[],values:{cols:2,rows:1,dx:10,dy:8}}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'blind',distance:6,anchor:'support'}});
    await build();
    const edge=await app.executeReferenced([pick([-31,2.5,20])],references=>({
      id:'feature.chamfer',payload:{distance:.6,references},
    }));
    assert.ok(edge.ok,edge.error?.message);
    sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.arc',payload:{sketchId,center:[0,5],start:[3,5],end:[-3,5]}});
    await run({id:'sketch.line',payload:{sketchId,from:[-3,5],to:[-3,-5]}});
    await run({id:'sketch.arc',payload:{sketchId,center:[0,-5],start:[-3,-5],end:[3,-5]}});
    await run({id:'sketch.line',payload:{sketchId,from:[3,-5],to:[3,5]}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    await run(boss(26,24,17));
    sketchId=await faceSketch(26,17);
    await run({id:'sketch.circle',payload:{sketchId,center:[26,0],diameter:6}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all',anchor:'support',
      hole:{kind:'counterbore',diameter:12,depth:2}}});
    await build(mountingVolume());
    const names=['Основание','Левая опора','Массив отверстий','Фаска','Продольный паз','Правая опора','Цековка'];
    for(const [i,f] of doc().features.entries())
      await run({id:'feature.history',payload:{op:'rename',name:names[i],featureId:f.id}});
    return parseCadDocument(save()) as CadPartDocument;
  }finally{app.dispose();}
}
