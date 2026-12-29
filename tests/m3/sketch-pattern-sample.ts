import {readFileSync} from 'node:fs';
import {parseCadDocument,type CadSketchId} from '../../src';
import {box,fixture,source} from './reference-fixture';

/** Optional local copy of plate-80.asa-cad.json. CI reconstructs the same
 * plate, through hole and raised pin without depending on external files. */
export async function patternPlate(){
  const path=process.env.ASA_CAD_PATTERN_INPUT;
  if(path)return parseCadDocument(readFileSync(path,'utf8'));
  const {app,save,run,build,pick}=fixture();
  try{
    await run(source(box(80)));
    const hole=await run({id:'sketch.create',payload:{support:'XY'}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId:hole,center:[0,0],diameter:38}});
    await run({id:'sketch.finish',payload:{sketchId:hole}});
    await run({id:'feature.cutExtrude',payload:{sketchId:hole,end:'through-all'}});
    await build();
    const support=await app.captureReference(pick([25,0,10],'face'));
    const sketchId=await run({id:'sketch.create',payload:{support}}) as CadSketchId;
    await run({id:'sketch.circle',payload:{sketchId,center:[16,16],diameter:3}});
    await run({id:'sketch.finish',payload:{sketchId}});
    await run({id:'feature.extrude',payload:{sketchId,distance:3}});
    return parseCadDocument(save());
  }finally{app.dispose();}
}

export const plateVolume=(count:number,d:number)=>32000-10*Math.PI*19**2+count*3*Math.PI*(d/2)**2;
