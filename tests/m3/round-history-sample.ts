import {parseCadDocument,type CadSketchId,type CadSketchEntityId,type CadPartDocument} from '../../src';
import {fixture} from './reference-fixture';

export const plate=(r:number)=>60*40*10-2*Math.PI*r*r*10+300;

export async function plateWithHoles(){
  const {run,app,save,build,pick}=fixture();
  const start=async()=>await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
  try{
    let sketchId=await start();
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[-30,-20],width:60,height:40}});
    await run({id:'feature.extrude',payload:{sketchId,distance:10}});
    sketchId=await start();
    const id=await run({id:'sketch.circle',payload:{sketchId,center:[-12,0],diameter:8}}) as CadSketchEntityId;
    await run({id:'sketch.change',payload:{sketchId,mode:'sketch.patternGrid',entityIds:[id],copy:true,
      anchor:[0,0],picks:[],values:{cols:2,rows:1,dx:24,dy:8}}});
    await run({id:'feature.cutExtrude',payload:{sketchId,end:'through-all'}});
    await build(plate(4)-300);
    const support=await app.captureReference(pick([0,13,10],'face'));
    sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.rectangle',payload:{sketchId,origin:[-5,10],width:10,height:6}});
    await run({id:'feature.extrude',payload:{sketchId,distance:5}});
    await build(plate(4));
    return parseCadDocument(save()) as CadPartDocument;
  }finally{app.dispose();}
}

export async function halfDisk(){
  const {run,app,save,build}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.arc',payload:{sketchId,center:[0,0],start:[10,0],end:[-10,0]}});
    await run({id:'sketch.line',payload:{sketchId,from:[-10,0],to:[10,0],orientation:'horizontal'}});
    await run({id:'feature.extrude',payload:{sketchId,distance:6}});
    await build(300*Math.PI);
    return parseCadDocument(save()) as CadPartDocument;
  }finally{app.dispose();}
}
