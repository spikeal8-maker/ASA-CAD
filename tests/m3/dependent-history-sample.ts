import assert from 'node:assert/strict';
import type {CadSketchId} from '../../src';
import {fixture} from './reference-fixture';

export const dependentHistoryVolume=96*48*8+24*20*12+Math.PI*25*8-24*(4-Math.PI)-12+18*20*9;
export const boss=(x:number,width:number,height:number)=>({id:'feature.primitive' as const,payload:{
  kind:'box' as const,cut:false,x,y:0,width,length:20,height,angle:0,wall:1,
}});

/** Two bosses, an upper cylinder on the left boss and two edge treatments.
 * The right boss can cross the complete left branch, in either direction. */
export async function dependentHistorySample(){
  const {app,run,doc,pick,build}=fixture();
  try{
    await run({id:'feature.box',payload:{sizeX:96,sizeY:48,sizeZ:8}});
    await run(boss(-24,24,20));
    await build(42624);
    const support=await app.captureReference(pick([-24,0,20],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[-24,0],diameter:10}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:8}});
    await build(42624+Math.PI*200);
    for(const fillet of [true,false]){
      const edge=pick([-24,fillet?-10:10,20]);
      const result=await app.executeReferenced([edge],references=>fillet?
        {id:'feature.fillet',payload:{radius:2,references}}:
        {id:'feature.chamfer',payload:{distance:1,references}});
      assert.ok(result.ok,result.error?.message);
      await build();
    }
    await run(boss(24,18,17));
    const names=['Плита','Бобышка','Втулка','Скругление','Фаска','Опора'];
    for(const [i,f] of doc().features.entries())
      await run({id:'feature.history',payload:{op:'rename',name:names[i],featureId:f.id}});
    await build(dependentHistoryVolume);
    return structuredClone(doc());
  }finally{app.dispose();}
}
