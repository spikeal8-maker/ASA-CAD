import {parseCadDocument,type CadPartDocument,type CadSketchId,type CadSketchEntityId} from '../../src';
import {fixture} from './reference-fixture';

// The cap consists of a half-disk and two tangent R4 quarter disks with
// a straight bridge between them. The through-hole stays in its own place.
export const tangentVolume=(r:number)=>8*(Math.PI*r*r/2+8*(r-4)+4*Math.PI);

// Exact area integral for the asymmetric variant with a 3 mm left
// shoulder. Origin at the crown centre, bottom line y = -4.
export function shoulderVolume(r:number){
  const x=-Math.sqrt((r-3)**2-1),angle=Math.PI+Math.asin(1/(r-3));
  const crown=r*r*angle;
  const left=9*(1.5*Math.PI-angle)+3*x*(-1-Math.sin(angle))-3*Math.cos(angle);
  const bottom=4*(r-4-x),right=8*Math.PI+4*(r-4);
  return 8*((crown+left+bottom+right)/2-4*Math.PI);
}

export async function tangentCap():Promise<CadPartDocument>{
  const {run,app,save,build}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const top=await run({id:'sketch.arc',payload:{sketchId,center:[0,0],start:[12,0],end:[-12,0]}}) as CadSketchEntityId;
    const left=await run({id:'sketch.arc',payload:{sketchId,center:[-8,0],start:[-12,0],end:[-8,-4]}}) as CadSketchEntityId;
    const right=await run({id:'sketch.arc',payload:{sketchId,center:[8,0],start:[8,-4],end:[12,0]}}) as CadSketchEntityId;
    await run({id:'sketch.line',payload:{sketchId,from:[-8,-4],to:[8,-4],orientation:'horizontal'}});
    await run({id:'sketch.circle',payload:{sketchId,center:[0,2],diameter:4}});
    for(const entityId of [top,left,right])
      await run({id:'dimension.radius',payload:{sketchId,entityId,value:entityId===top?12:4}});
    await run({id:'feature.extrude',payload:{sketchId,distance:8}});
    await build(tangentVolume(12));
    return parseCadDocument(save()) as CadPartDocument;
  }finally{app.dispose();}
}
