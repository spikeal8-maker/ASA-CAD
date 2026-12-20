import {checkStep,type StepSource} from '../contracts/importedBody';
import type {Primitive} from '../contracts/primitive';
import {shapeBounds,shapeVolume} from './ShapeAnalysis';

type Keep=(native:any)=>any;
const invalid='STEP должен содержать только замкнутые твёрдые тела';

/** All work is synchronous within one kernel call. Never use an input file
 * name for the virtual path or keep native reader/writer handles in a document. */
function exchange<T>(oc:any,operation:(keep:Keep,path:string)=>T):T{
  const handles:any[]=[];
  const path='asa_body_exchange.stp';
  try{
    return operation(obj=>{handles.push(obj);return obj;},path);
  }finally{
    try{oc.FS.unlink(path);}catch{/* Reader or writer failed before creating the file. */}
    for(const obj of handles.reverse())obj.delete();
  }
}

function validSolids(oc:any,shape:any,keep:Keep){
  if(shape.IsNull())throw Error(invalid);
  const {TopAbs_SOLID:solid,TopAbs_SHAPE:all,TopAbs_SHELL,TopAbs_FACE,TopAbs_WIRE,TopAbs_EDGE,TopAbs_VERTEX}=oc.TopAbs_ShapeEnum;
  if(!keep(new oc.TopExp_Explorer_2(shape,solid,all)).More())throw Error(invalid);
  for(const type of [TopAbs_SHELL,TopAbs_FACE,TopAbs_WIRE,TopAbs_EDGE,TopAbs_VERTEX]){
    if(keep(new oc.TopExp_Explorer_2(shape,type,solid)).More())throw Error(invalid);
  }
  if(!keep(new oc.BRepCheck_Analyzer(shape,true,false)).IsValid_2()||!(shapeVolume(oc,shape,true)>0))throw Error(invalid);
}

function readStep<T>(oc:any,source:StepSource,consume:(shape:any,keep:Keep)=>T){
  checkStep(source);
  return exchange(oc,(keep,path)=>{
    oc.FS.writeFile(path,new TextEncoder().encode(source.text));
    const reader=keep(new oc.STEPControl_Reader_1());
    if(reader.ReadFile(path)!==oc.IFSelect_ReturnStatus.IFSelect_RetDone)throw Error('Не удалось прочитать STEP');
    const roots=reader.NbRootsForTransfer();
    if(!roots||reader.TransferRoots(keep(new oc.Message_ProgressRange_1()))!==roots)
      throw Error('Ядро не смогло перенести все компоненты STEP');
    const shape=keep(reader.OneShape());
    validSolids(oc,shape,keep);
    return consume(shape,keep);
  });
}

export function stepBounds(oc:any,source:StepSource){
  return readStep(oc,source,shape=>shapeBounds(oc,shape));
}

export function stepSolid(oc:any,p:Primitive,source:StepSource){
  return readStep(oc,source,(shape,keep)=>{
    const b=shapeBounds(oc,shape);
    const x=(b.minX+b.maxX)/2,y=(b.minY+b.maxY)/2,z=b.minZ;
    const sx=p.width/(b.maxX-b.minX)*(p.flip?-1:1),sy=p.length/(b.maxY-b.minY),sz=p.height/(b.maxZ-b.minZ);
    // Preserve analytic surfaces unless the user actually stretches them.
    if(Math.abs(sx)===sy&&sy===sz){
      const tr=keep(new oc.gp_Trsf_1());
      tr.SetValues(sx,0,0,-sx*x,0,sy,0,-sy*y,0,0,sz,-sz*z);
      return keep(new oc.BRepBuilderAPI_Transform_2(shape,tr,false)).Shape();
    }
    const g=keep(new oc.gp_GTrsf_1());
    for(const [i,scale] of [sx,sy,sz].entries()){
      g.SetValue(i+1,i+1,scale);
      g.SetValue(i+1,4,-scale*[x,y,z][i]);
    }
    const stretch=keep(new oc.BRepBuilderAPI_GTransform_2(shape,g,true));
    if(!stretch.IsDone())throw Error('Не удалось изменить размеры STEP');
    const result=keep(stretch.Shape());
    validSolids(oc,result,keep);
    return stretch.Shape();
  });
}

export function writeStep(oc:any,shapes:any[]):Uint8Array{
  if(!shapes.length)throw Error('Нет тел для экспорта');
  return exchange(oc,(keep,path)=>{
    const writer=keep(new oc.STEPControl_Writer_1());
    const mode=oc.STEPControl_StepModelType.STEPControl_AsIs;
    const done=oc.IFSelect_ReturnStatus.IFSelect_RetDone;
    for(const shape of shapes){
      validSolids(oc,shape,keep);
      if(writer.Transfer(shape,mode,true,keep(new oc.Message_ProgressRange_1()))!==done)
        throw Error('Не удалось передать все тела в STEP');
    }
    if(writer.Write(path)!==done)throw Error('Не удалось записать STEP');
    return new Uint8Array(oc.FS.readFile(path,{encoding:'binary'}));
  });
}
