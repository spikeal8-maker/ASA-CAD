import type { CadFeature, CadPartDocument } from '../contracts/document';
import { resolveShellReferenceFace } from './OpenCascadeReferenceResolver';
import { shapeVolume } from './ShapeAnalysis';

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
    const offset = Number(feature.parameters.offset);
    const face = keep(resolveShellReferenceFace(oc, target, ref, feature.name, shapes));
    const surface = keep(new oc.BRepAdaptor_Surface_2(face, true));
    if (surface.GetType() !== oc.GeomAbs_SurfaceType.GeomAbs_Plane) throw Error('Выберите плоскую грань');
    const normal = keep(keep(keep(surface.Plane()).Axis()).Direction());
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
