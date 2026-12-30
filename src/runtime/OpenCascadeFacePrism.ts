import type { CadFeature, CadPartDocument } from '../contracts/document';
import { resolveShellReferenceFace } from './OpenCascadeReferenceResolver';
import { shapeVolume } from './ShapeAnalysis';
import {splitFace} from './SplitFace';
import {replaceInclined,replaceCylinder,xyz} from './PlaneTrim';
import {scale} from '../contracts/construction/geometry';

/** Sweep the exact trimmed face, including all its inner wires. Never rebuild
 * the profile from tessellation or convert an imported sketch to a rectangle. */
export function evaluateFacePrism(oc: any, part: CadPartDocument, feature: CadFeature,
  target: any, shapes: ReadonlyMap<string, any>) {
  const ref = part.stableReferences.find(item => item.id === feature.inputReferences[0]);
  if (!target || !ref) throw Error('Не найдена исходная грань');
  const owned: any[] = [];
  const keep = (value: any) => { owned.push(value); return value; };
  const solids = (shape: any) => {
    const kind = oc.TopAbs_ShapeEnum;
    const it = keep(new oc.TopExp_Explorer_2(shape, kind.TopAbs_SOLID, kind.TopAbs_SHAPE));
    let n = 0;
    for (; it.More(); it.Next()) n++;
    return n;
  };
  const failed = 'Не удалось сместить грань. Уменьшите расстояние или выберите другую грань';
  try {
    let offset = Number(feature.parameters.offset);
    const face = keep(resolveShellReferenceFace(oc, target, ref, feature.name, shapes));
    if(feature.type==='edit-faces'&&['split','silhouette'].includes(String(feature.parameters.operation)))
      return splitFace(oc,target,face,feature,keep);
    const references=()=>feature.inputReferences.slice(1).map(id=>{
      const next=part.stableReferences.find(r=>r.id===id);
      if(!next)throw Error('Не найдена опорная грань');
      return keep(resolveShellReferenceFace(oc,target,next,feature.name,shapes));
    });
    if(feature.type==='edit-faces'&&feature.parameters.operation==='remove'){
      const remove=keep(new oc.BRepAlgoAPI_Defeaturing());
      const faces=[face,...references()];
      remove.SetShape(target);
      remove.SetToFillHistory(true);
      for(const f of faces)remove.AddFaceToRemove(f);
      remove.Build(keep(new oc.Message_ProgressRange_1()));
      const reason='Удаление не восстановило замкнутое тело. Выберите все грани отверстия или выступа.';
      if(!remove.IsDone()||faces.some(f=>!remove.IsDeleted(f)))throw Error(reason);
      const result=remove.Shape();
      try{
        if(result.IsNull()||solids(result)!==solids(target)||!keep(new oc.BRepCheck_Analyzer(result,true,false)).IsValid_2()||
          !(shapeVolume(oc,result)>1e-9))throw Error(reason);
        return result;
      }catch(e){result.delete();throw e;}
    }
    const surface = keep(new oc.BRepAdaptor_Surface_2(face, true));
    if (surface.GetType() !== oc.GeomAbs_SurfaceType.GeomAbs_Plane) throw Error('Выберите плоскую грань');
    const plane=keep(surface.Plane());
    const normal = keep(keep(plane.Axis()).Direction());
    if(feature.type==='edit-faces'){
      const [to]=references();
      const ad=keep(new oc.BRepAdaptor_Surface_2(to,true));
      const out=scale(xyz(normal),face.Orientation_1()===oc.TopAbs_Orientation.TopAbs_REVERSED?-1:1);
      if(ad.GetType()===oc.GeomAbs_SurfaceType.GeomAbs_Cylinder)
        return replaceCylinder(oc,target,face,out,xyz(keep(plane.Location())),keep(ad.Cylinder()),keep,solids);
      if(ad.GetType()!==oc.GeomAbs_SurfaceType.GeomAbs_Plane)throw Error('В качестве опоры выберите плоскость или цилиндр');
      const other=keep(ad.Plane()),axis=keep(keep(other.Axis()).Direction());
      if(Math.abs(normal.Dot(axis))<1-1e-9){
        return replaceInclined(oc,target,face,out,xyz(keep(other.Location())),xyz(axis),keep,solids);
      }
      const a=keep(plane.Location()),b=keep(other.Location());
      const d=(b.X()-a.X())*normal.X()+(b.Y()-a.Y())*normal.Y()+(b.Z()-a.Z())*normal.Z();
      offset=face.Orientation_1()===oc.TopAbs_Orientation.TopAbs_REVERSED?-d:d;
      if(Math.abs(offset)<1e-6)throw Error('Плоскости уже совпадают.');
    }
    const k = face.Orientation_1() === oc.TopAbs_Orientation.TopAbs_REVERSED ? -offset : offset;
    const vector = keep(new oc.gp_Vec_4(k * normal.X(), k * normal.Y(), k * normal.Z()));
    const sweep = keep(new oc.BRepPrimAPI_MakePrism_1(face, vector, true, true));
    if (!sweep.IsDone()) throw Error(failed);
    const tool = keep(sweep.Shape());
    const progress = keep(new oc.Message_ProgressRange_1());
    const operation = keep(offset > 0 ? new oc.BRepAlgoAPI_Fuse_3(target, tool, progress)
      : new oc.BRepAlgoAPI_Cut_3(target, tool, progress));
    if (!operation.IsDone()) throw Error(failed);
    operation.SimplifyResult(true, true, 1e-8);
    const result = operation.Shape();
    try {
      if (result.IsNull() || !keep(new oc.BRepCheck_Analyzer(result, true, false)).IsValid_2()) throw Error(failed);
      const before = shapeVolume(oc, target), after = shapeVolume(oc, result);
      if (!(after > 1e-9) || !Number.isFinite(after)
          || !((after - before) * Math.sign(offset) > 1e-9)) throw Error(failed);
      if (solids(result) !== solids(target)) throw Error('Смещение меняет число тел. Уменьшите расстояние');
      return result;
    } catch (error) {
      result.delete();
      throw error;
    }
  } catch (error) {
    if (error instanceof Error) throw error;
    throw Error(failed);
  } finally {
    for (const item of owned.reverse()) item.delete();
  }
}
