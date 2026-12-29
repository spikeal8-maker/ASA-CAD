import type { CadFeature, CadPartDocument } from '../contracts/document';
import { resolveFilletReferenceEdge,resolveShellReferenceFace } from './OpenCascadeReferenceResolver';
import { shapeBounds, shapeVolume } from './ShapeAnalysis';

/** Constant-angle draft. The neutral plane remains fixed, the direction points into the side face. */
export function evaluateDraftAngle(
  oc: any, part: CadPartDocument, feature: CadFeature, target: any, shapes: ReadonlyMap<string, any>,
) {
  if (!target) throw Error('Нет тела для уклона');
  const owned: any[] = [];
  const keep = (value: any) => { owned.push(value); return value; };
  function planeFace(index: number) {
    const ref = part.stableReferences.find(item => item.id === feature.inputReferences[index]);
    if (!ref) throw Error('Не найдена грань уклона');
    const face = keep(resolveShellReferenceFace(oc, target, ref, feature.name, shapes));
    const surface = keep(new oc.BRepAdaptor_Surface_2(face, true));
    if (surface.GetType() !== oc.GeomAbs_SurfaceType.GeomAbs_Plane) throw Error('Для уклона нужна плоская грань');
    const plane = keep(surface.Plane());
    const normal = keep(keep(plane.Axis()).Direction());
    return { face, normal, point: keep(plane.Location()) };
  }
  try {
    const { plane, angle } = feature.parameters;
    const side = planeFace(0);
    function baseline(){
      const ref=part.stableReferences.find(item=>item.id===feature.inputReferences[1]);
      if(!ref)throw Error('Не найдена базовая линия уклона');
      const edge=keep(resolveFilletReferenceEdge(oc,target,ref,feature.name,shapes));
      const it=keep(new oc.TopExp_Explorer_2(side.face,oc.TopAbs_ShapeEnum.TopAbs_EDGE,oc.TopAbs_ShapeEnum.TopAbs_SHAPE));
      for(;it.More();it.Next())if(keep(it.Current()).IsSame(edge))break;
      if(!it.More())throw Error('Выберите ребро, ограничивающее грань уклона');
      const curve=keep(new oc.BRepAdaptor_Curve_2(edge));
      if(curve.GetType()!==oc.GeomAbs_CurveType.GeomAbs_Line)throw Error('Базовое ребро должно быть прямым');
      const line=keep(curve.Line()),axis=keep(line.Direction());
      return {point:keep(line.Location()),normal:keep(side.normal.Crossed(axis))};
    }
    const neutral = plane === 'edge'?baseline():plane === 'face' ? planeFace(1) : {
      normal: keep(new oc.gp_Dir_4(+(plane === 'YZ'), +(plane === 'XZ'), +(plane === 'XY'))),
      point: keep(new oc.gp_Pnt_3(0, 0, 0)),
    };
    const { normal: n, point: p } = neutral;
    if (Math.abs(n.Dot(side.normal)) > 1e-7) throw Error('Грань уклона должна быть перпендикулярна опорной плоскости');
    const b = shapeBounds(oc, side.face);
    const height = ((b.minX + b.maxX) / 2 - p.X()) * n.X()
      + ((b.minY + b.maxY) / 2 - p.Y()) * n.Y() + ((b.minZ + b.maxZ) / 2 - p.Z()) * n.Z();
    const sign = height < -1e-7 ? -1 : 1;
    const direction = keep(new oc.gp_Dir_4(sign * n.X(), sign * n.Y(), sign * n.Z()));
    const fixed = keep(new oc.gp_Pln_3(p, direction));
    const operation = keep(new oc.BRepOffsetAPI_DraftAngle_2(target));
    const failed = 'Невозможно построить уклон. Уменьшите угол или смените опорную плоскость';
    operation.Add(side.face, direction, Number(angle) * Math.PI / 180, fixed, true);
    if (!operation.AddDone()) throw Error(failed);
    operation.Build(keep(new oc.Message_ProgressRange_1()));
    if (!operation.IsDone()) throw Error(failed);
    const result = operation.Shape();
    try {
      if (result.IsNull() || !keep(new oc.BRepCheck_Analyzer(result, true, false)).IsValid_2()
          || !(shapeVolume(oc, result) > 1e-9)) throw Error(failed);
      return result;
    } catch (error) {
      result.delete();
      throw error;
    }
  } catch (error) {
    if (error instanceof Error) throw error;
    throw Error('Ядро не построило уклон. Проверьте угол и выбранные грани');
  } finally {
    for (const item of owned.reverse()) item.delete();
  }
}
