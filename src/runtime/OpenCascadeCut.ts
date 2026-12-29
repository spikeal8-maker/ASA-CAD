import type { CadSketchProfile } from '../application/SketchProfile';
import type { CadFeature } from '../contracts/document';
import type { CadSketchPlaneFrame } from '../contracts/sketchWorkplane';
import { drillTool } from './OpenCascadeDrill';
import { buildHoleTool } from './OpenCascadeHole';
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
  measure:Measure,span:number,side:unknown,depth:number,rim:unknown,bottom:unknown,angle:unknown){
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
    const drill=bottom===undefined||bottom==='flat'?undefined:drillTool(oc,profile,frame,entry,along,bottom,angle);
    if(depth+(drill?.extra??0)+floor>high-low)throw Error('Глубина выреза достигает обратной стороны. Уменьшите её или выберите «Насквозь».');
    const start=(length:number)=>along?entry:entry-length;
    const make=drill?.make??((length:number)=>profilePrism(oc,profile,frame,start(length),length));
    probe=make(depth+floor);
    inside=boolean(oc,'Common',target,probe);
    const expected=measure.volume(probe),actual=measure.volume(inside);
    if(!(actual>0&&Math.abs(expected-actual)<=Math.max(1e-8,expected*1e-8)))
      throw Error('Контур пересекает уступ, другой вырез или обратную поверхность. Проверьте сторону и глубину.');
    return make(depth);
  }finally{
    inside?.delete();probe?.delete();material?.delete();sweep.delete();
  }
}

/** Captured-face UI blind cuts start at the support plane behind the outward
 * normal. Validate the required depth and reject through/lost cuts. */
function fromProfilePlane(oc:any,target:any,frame:CadSketchPlaneFrame,profile:CadSketchProfile,
  measure:Measure,span:number,depth:number){
  const sweep=profilePrism(oc,profile,frame,-span,span*2);
  const floor=1e-4;
  let material,probe,inside;
  try{
    material=boolean(oc,'Common',target,sweep);
    if(!(measure.volume(material)>0))throw Error('Контур выреза не попадает на материал детали.');
    const b=measure.bounds(material),{origin,normal}=frame;
    let min=Infinity;
    for(const x of [b.minX,b.maxX])for(const y of [b.minY,b.maxY])for(const z of [b.minZ,b.maxZ]){
      const t=(x-origin[0])*normal[0]+(y-origin[1])*normal[1]+(z-origin[2])*normal[2];
      if(t<min)min=t;
    }
    if(depth+floor> -min)throw Error('Глубина выреза достигает обратной стороны. Уменьшите её или выберите «Насквозь».');
    probe=profilePrism(oc,profile,frame,-(depth+floor),depth+floor);
    inside=boolean(oc,'Common',target,probe);
    const expected=measure.volume(probe),actual=measure.volume(inside);
    if(!(actual>0&&Math.abs(expected-actual)<=Math.max(1e-8,expected*1e-8)))
      throw Error('Контур пересекает уступ, другой вырез или обратную поверхность. Проверьте сторону и глубину.');
    return profilePrism(oc,profile,frame,-depth,depth);
  }finally{
    inside?.delete();probe?.delete();material?.delete();sweep.delete();
  }
}

/** UI origin-plane blind cuts start at frame coordinate 0 (the displayed profile
 * plane). Prefer +frame.normal when the full probe lies in material, otherwise
 * use -normal; this anchors reverse bodies at the profile plane too. */
function fromProfileAnchor(oc:any,target:any,frame:CadSketchPlaneFrame,profile:CadSketchProfile,
  measure:Measure,span:number,depth:number){
  const floor=1e-4;
  const sweep=profilePrism(oc,profile,frame,-span,span*2);
  const make=(length:number)=>profilePrism(oc,profile,frame,0,length);
  const makeBack=(length:number)=>profilePrism(oc,profile,frame,-length,length);
  let material;
  try{
    material=boolean(oc,'Common',target,sweep);
    if(!(measure.volume(material)>0))throw Error('Контур выреза не попадает на материал детали.');
    const contained=(build:(length:number)=>any)=>{
      const probe=build(depth+floor);
      let inside;
      try{
        inside=boolean(oc,'Common',target,probe);
        const expected=measure.volume(probe),actual=measure.volume(inside);
        return actual>0&&Math.abs(expected-actual)<=Math.max(1e-8,expected*1e-8);
      }finally{
        inside?.delete();probe.delete();
      }
    };
    if(contained(make))return make(depth);
    if(contained(makeBack))return makeBack(depth);
    const b=measure.bounds(material),{origin,normal}=frame;
    let min=Infinity,max=-Infinity;
    for(const x of [b.minX,b.maxX])for(const y of [b.minY,b.maxY])for(const z of [b.minZ,b.maxZ]){
      const t=(x-origin[0])*normal[0]+(y-origin[1])*normal[1]+(z-origin[2])*normal[2];
      if(t<min)min=t;
      if(t>max)max=t;
    }
    if(depth+floor>max&&depth+floor> -min)
      throw Error('Глубина выреза достигает обратной стороны. Уменьшите её или выберите «Насквозь».');
    throw Error('Контур пересекает уступ, другой вырез или обратную поверхность. Проверьте сторону и глубину.');
  }finally{
    material?.delete();sweep.delete();
  }
}

export function cutProfile(oc:any,target:any,feature:CadFeature,frame:CadSketchPlaneFrame,
  profile:CadSketchProfile|CadSketchProfile[],measure:Measure):any{
  if(Array.isArray(profile)){
    if(!profile.length)throw Error('Эскиз не содержит замкнутых контуров');
    // Each copy must actually cut material. A silent no-op hidden in one
    // large Boolean would leave the pattern count different from the sketch.
    let result=target;
    try{
      for(const region of profile){
        const next=cutProfile(oc,result,feature,frame,region,measure);
        if(result!==target)result.delete();
        result=next;
      }
      return result;
    }catch(error){
      if(result!==target)result.delete();
      throw error;
    }
  }
  const {distance,end,entrySide,bottom,coneAngle,anchor,hole}=feature.parameters;
  if(hole!==undefined&&(entrySide!==undefined||bottom!==undefined||coneAngle!==undefined
    ||(anchor!=='profile'&&anchor!=='support')))
    throw Error('Проверьте параметры фасонного отверстия.');
  if((bottom!==undefined||coneAngle!==undefined)&&
    (end!=='blind'||entrySide===undefined||(bottom!=='cone'&&coneAngle!==undefined)))
    throw Error('Проверьте параметры дна отверстия.');
  if(anchor!==undefined&&((anchor!=='profile'&&anchor!=='support')||entrySide!==undefined
    ||(end!=='blind'&&hole===undefined)))
    throw Error('Проверьте привязку глухого выреза.');
  const b=measure.bounds(target);
  const span=Math.hypot(b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ)
    +Math.hypot(...frame.origin)+Math.hypot((b.minX+b.maxX)/2,(b.minY+b.maxY)/2,(b.minZ+b.maxZ)/2)+2;
  if(hole!==undefined){
    if(end!=='through-all'&&end!=='blind')throw Error('Проверьте параметры фасонного отверстия.');
    const tool=buildHoleTool(oc,target,frame,profile,measure,{
      end,distance,anchor:anchor as 'profile'|'support',hole,span,
    });
    try{
      const before=measure.volume(target),common=boolean(oc,'Common',target,tool);
      let removed;
      try{removed=measure.volume(common);}finally{common.delete();}
      const result=boolean(oc,'Cut',target,tool);
      const after=measure.volume(result);
      if(!(removed>1e-9&&Number.isFinite(after)&&after<before-1e-9
        &&Math.abs((before-after)-removed)<=Math.max(1e-6,removed*1e-6))){
        result.delete?.();
        throw Error('Не удалось подтвердить корректный вырез фасонного отверстия.');
      }
      return result;
    }finally{tool.delete();}
  }
  let tool;
  if(end==='through-all'){
    tool=profilePrism(oc,profile,frame,-span,2*span);
  }else{
    if(typeof distance!=='number'||!Number.isFinite(distance)||distance<=0)
      throw Error(feature.name+': blind distance must be positive');
    if(anchor==='profile'){
      tool=fromProfileAnchor(oc,target,frame,profile,measure,span,distance);
    }else if(anchor==='support'){
      tool=fromProfilePlane(oc,target,frame,profile,measure,span,distance);
    }else if(entrySide===undefined){
      // Legacy saved-document convention: raw prism behind the profile plane.
      tool=profilePrism(oc,profile,frame,-distance,distance);
    }else{
      tool=fromSurface(oc,target,frame,profile,measure,span,entrySide,distance,feature.parameters.entryPosition,bottom,coneAngle);
    }
  }
  try {
    // A successful Boolean can still return the unchanged target (e.g. a circle beside a face).
    const result = boolean(oc, 'Cut', target, tool);
    try {
      const before = measure.volume(target), after = measure.volume(result);
      const tolerance = Math.max(1e-9, Math.abs(before) * Number.EPSILON * 64);
      if (!Number.isFinite(after) || after <= tolerance) {
        throw Error('Вырез удаляет всю деталь. Уменьшите контур или глубину.');
      }
      // Old blind cuts without an anchor were directed behind the sketch.
      // A forward extrusion could retain its volume in those saved documents.
      const legacyBlind = end === 'blind' && anchor === undefined && entrySide === undefined;
      if (!(before - after > tolerance || (legacyBlind && Math.abs(before - after) <= tolerance))) {
        throw Error('Контур выреза не попадает на материал детали. Проверьте положение эскиза.');
      }
      return result;
    } catch (error) {
      result.delete();
      throw error;
    }
  } finally { tool.delete(); }
}
