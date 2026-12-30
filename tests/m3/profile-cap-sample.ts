import {parseCadDocument,type CadSketchId} from '../../src';
import {cap,capVolume} from './cap-sample';
import {fixture} from './reference-fixture';

export const expected=(x:number,z:number)=>8*(1200+15*(x+10)-9*Math.PI)+capVolume(z);
export async function support(){
  const {doc,run,build,app,save}=fixture();
  try{
    const sketchId=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    const points:[number,number][]=[[-50,-15],[-10,-15],[-10,15],[-50,15]];
    for(const [i,from] of points.entries())
      await run({id:'sketch.line',payload:{sketchId,from,to:points[(i+1)%points.length]}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:8}});
    await build(9600);
    for(const {tool,name,values} of cap())await run({id:'feature.construction',payload:{op:'create',tool,name,values}});
    const [id,other,...extra]=doc().constructions!.map(s=>s.id);
    await run({id:'feature.construction',payload:{op:'sewSurface',id,other,extra,join:true}});
    await run({id:'feature.construction',payload:{op:'shellSolid',id,linked:true}});
    await build(13600);
    const cut=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId:cut,center:[-27,0],diameter:6}});
    await run({id:'sketch.finish',payload:{sketchId:cut}});
    await run({id:'feature.cutExtrude',payload:{sketchId:cut,end:'through-all'}});
    await build(expected(-10,16.4));
    return parseCadDocument(save()) as ReturnType<typeof doc>;
  }finally{app.dispose();}
}
