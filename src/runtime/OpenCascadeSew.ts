import {shellTopology,sewTolerance} from '../contracts/construction/seam';
import type {SheetData} from '../contracts/construction/parametric';
import {shapeVolume} from './ShapeAnalysis';

type Keep=(v:any)=>any;
export function sewSheets(oc:any,keep:Keep,items:SheetData[],face:(item:SheetData)=>any,solid:boolean){
  const topology=shellTopology(items);
  if(solid&&!topology.closed)throw Error('Для тела нужно закрыть все свободные кромки оболочки');
  const sew=keep(new oc.BRepBuilderAPI_Sewing(sewTolerance,true,true,true,false));
  for(const [i,item] of items.entries()){
    const patch=face(item);
    sew.Add(topology.reversed.get(i)?keep(patch.Reversed()):patch);
  }
  const progress=()=>keep(new oc.Message_ProgressRange_1());
  sew.Perform(progress());
  const shape=keep(sew.SewedShape()),k=oc.TopAbs_ShapeEnum;
  const valid=(item:any)=>keep(new oc.BRepCheck_Analyzer(item,true,false)).IsValid_2();
  if(shape.IsNull()||shape.ShapeType()!==k.TopAbs_SHELL||!valid(shape)||
    sew.NbContigousEdges()!==topology.joins.length||sew.NbFreeEdges()!==topology.free||
    sew.NbMultipleEdges()||sew.NbDeletedFaces())throw Error('Ядро не смогло собрать общую оболочку без изменения кромок');
  const ex=keep(new oc.TopExp_Explorer_2(shape,k.TopAbs_FACE,k.TopAbs_SHAPE));
  let found=0;
  for(;ex.More();ex.Next())found++;
  if(found!==items.length)throw Error('При сшивке изменилось число граней');
  if(!keep(new oc.BRepAlgoAPI_Check_2(shape,true,true,progress())).IsValid())
    throw Error('Обнаружены самопересечения или слишком короткие кромки оболочки');
  const props=keep(new oc.GProp_GProps_1());
  oc.BRepGProp.SurfaceProperties_2(shape,props,1e-9,false);
  const area=props.Mass() as number;
  if(!(area>0&&Number.isFinite(area)))throw Error('Не удалось определить площадь оболочки');
  const report={area,closed:topology.closed,joins:topology.joins.length,free:topology.free};
  if(!topology.closed)return {shape,...report,volume:undefined};
  const maker=keep(new oc.BRepBuilderAPI_MakeSolid_1());
  maker.Add(keep(oc.TopoDS.Shell_1(shape)));
  if(!maker.IsDone())throw Error('Не удалось создать твёрдое тело');
  const body=keep(maker.Solid());
  if(!oc.BRepLib.OrientClosedSolid(body)||!valid(body))throw Error('Не удалось согласовать нормали замкнутой оболочки');
  const volume=shapeVolume(oc,body,true);
  if(!(volume>0&&Number.isFinite(volume)))throw Error('Оболочка не ограничивает ненулевой объём');
  return {shape:solid?body:shape,...report,volume};
}
