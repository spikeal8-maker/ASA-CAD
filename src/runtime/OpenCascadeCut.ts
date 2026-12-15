import type { CadSketchProfile } from '../application/SketchProfile';
import type { CadFeature } from '../contracts/document';
import type { CadSketchPlaneFrame } from '../contracts/sketchWorkplane';
import { profilePrism } from './OpenCascadeProfileSolid';

type Box={minX:number;minY:number;minZ:number;maxX:number;maxY:number;maxZ:number};
type Measure={bounds:(shape:any)=>Box;volume:(shape:any)=>number};

function boolean(oc:any,kind:'Common'|'Cut',a:any,b:any){
  const progress=new oc.Message_ProgressRange_1();
  let op;
  try{
    op=new oc['BRepAlgoAPI_'+kind+'_3'](a,b,progress);
    op.Build(progress);
    if(!op.IsDone())throw Error('Не удалось выполнить операцию вырезания.');
    return op.Shape();
  }finally{op?.delete();progress.delete();}
}

/** Drawing cuts on the three principal planes. Intersect the actual B-Rep with
 * the swept footprint: a shoulder need not be at the overall stock extremum.
 * Require the entire cut plus a thin floor to lie inside the material. */
function fromSurface(oc:any,target:any,frame:CadSketchPlaneFrame,profile:CadSketchProfile,
  measure:Measure,span:number,side:unknown,depth:number,rim:unknown){
  const axis=frame.normal.findIndex(n=>Math.abs(n)===1);
  if(axis<0||frame.origin.some(n=>n!==0)||(side!=='min'&&side!=='max'))
    throw Error('Для выреза с поверхности укажите сторону и одну из трёх основных плоскостей.');
  const sign=frame.normal[axis],positive=side==='max';
  const sweep=profilePrism(oc,profile,frame,-span,span*2);
  let material,probe,inside;
  try{
    material=boolean(oc,'Common',target,sweep);
    if(!(measure.volume(material)>0))throw Error('Контур выреза не попадает на материал детали.');
    const b=measure.bounds(material);
    const low=[b.minX,b.minY,b.minZ][axis],high=[b.maxX,b.maxY,b.maxZ][axis];
    const entry=(positive?high:low)*sign,along=positive?sign<0:sign>0;
    if(rim!==undefined&&(typeof rim!=='number'||!Number.isFinite(rim)||Math.abs(entry*sign-rim)>1e-5))
      throw Error('Контур глубины не совпадает с поверхностью входа. Проверьте штриховые линии.');
    const floor=1e-4;
    if(depth+floor>high-low)throw Error('Глубина выреза достигает обратной стороны. Уменьшите её или выберите «Насквозь».');
    const start=(length:number)=>along?entry:entry-length;
    probe=profilePrism(oc,profile,frame,start(depth+floor),depth+floor);
    inside=boolean(oc,'Common',target,probe);
    const expected=measure.volume(probe),actual=measure.volume(inside);
    if(!(actual>0&&Math.abs(expected-actual)<=Math.max(1e-8,expected*1e-8)))
      throw Error('Контур пересекает уступ, другой вырез или обратную поверхность. Проверьте сторону и глубину.');
    return profilePrism(oc,profile,frame,start(depth),depth);
  }finally{
    inside?.delete();probe?.delete();material?.delete();sweep.delete();
  }
}

export function cutProfile(oc:any,target:any,feature:CadFeature,frame:CadSketchPlaneFrame,
  profile:CadSketchProfile,measure:Measure){
  const {distance,end,entrySide}=feature.parameters;
  const b=measure.bounds(target);
  const span=Math.hypot(b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ)
    +Math.hypot(...frame.origin)+Math.hypot((b.minX+b.maxX)/2,(b.minY+b.maxY)/2,(b.minZ+b.maxZ)/2)+2;
  let tool;
  if(end==='through-all'){
    tool=profilePrism(oc,profile,frame,-span,2*span);
  }else{
    if(typeof distance!=='number'||!Number.isFinite(distance)||distance<=0)
      throw Error(feature.name+': blind distance must be positive');
    // Preserve the sketch-plane convention of existing v4 blind cuts.
    tool=entrySide===undefined?profilePrism(oc,profile,frame,-distance,distance)
      :fromSurface(oc,target,frame,profile,measure,span,entrySide,distance,feature.parameters.entryPosition);
  }
  try{return boolean(oc,'Cut',target,tool);}
  finally{tool.delete();}
}
