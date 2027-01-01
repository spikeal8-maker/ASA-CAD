import {parseCadDocument,type CadPartDocument,type CadSketchId,type CadSketchEntityId,type CadPoint2 as P} from '../../src';
import {createCadId,type CadConstraintId} from '../../src/contracts/ids';
import {fixture} from './reference-fixture';

export const segmentVolume=(r:number,major=false)=>{
  const area=r*r*Math.asin(3/r)-3*Math.sqrt(r*r-9);
  return 4*(major?Math.PI*r*r-area:area);
};

export async function fixedSegment({major=false,reverse=false,explicit=true,vertical=false}={}):Promise<CadPartDocument>{
  const {run,app,save}=fixture();
  try{
    const p=(x:number,y:number):P=>vertical?[7-y,11+x]:[x,y];
    const start=p(3,0),end=p(-3,0),center=p(0,major?4:-4);
    const from=reverse?start:end,to=reverse?end:start;
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const arc=await run({id:'sketch.arc',payload:{sketchId,center,start,end}}) as CadSketchEntityId;
    const chord=await run({id:'sketch.line',payload:{sketchId,from,to}}) as CadSketchEntityId;
    await run({id:'constraint.fixed',payload:{sketchId,entityId:chord,frozenGeometry:{type:'line',from,to}}});
    await run({id:'dimension.radius',payload:{sketchId,entityId:arc,value:5}});
    await run({id:'feature.extrude',payload:{sketchId,distance:4}});
    const part=parseCadDocument(save()) as CadPartDocument;
    // The interactive coincident command only creates line/line links.
    // Saved sketches also support explicit arc endpoint references.
    if(explicit)for(const point of ['a','b'] as const){
      const id=createCadId<CadConstraintId>('constraint');
      part.sketches[0].constraintIds.push(id);
      part.constraints.push({id,type:'coincident',entityIds:[arc,chord],data:{refs:[
        {entityId:arc,point},{entityId:chord,point:reverse?point:point==='a'?'b':'a'},
      ]}});
    }
    return part;
  }finally{app.dispose();}
}
