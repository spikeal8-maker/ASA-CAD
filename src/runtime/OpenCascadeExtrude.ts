import { shapeVolume,type Integration } from './ShapeAnalysis';

/** The history owns the target. This operation consumes only the new prism
 * and transfers ownership of a successful result to the next history step. */
export function fuseExtrusion(oc: any, target: any, prism: any, requireGrowth: boolean, adaptive: Integration) {
  const failed = 'Не удалось объединить выдавливание с деталью. Проверьте профиль и направление.';
  let progress, operation, result, check;
  try {
    progress = new oc.Message_ProgressRange_1();
    operation = new oc.BRepAlgoAPI_Fuse_3(target, prism, progress);
    if (!operation.IsDone()) throw Error(failed);
    result = operation.Shape();
    if (result.IsNull()) throw Error(failed);
    // Earlier files may intentionally contain a wholly enclosed extrusion.
    // Only new additive UI operations opt into the material-change check.
    if (requireGrowth) {
      check = new oc.BRepCheck_Analyzer(result, true, false);
      if (!check.IsValid_2()) throw Error(failed);
      const before = shapeVolume(oc, target, adaptive);
      const after = shapeVolume(oc, result, adaptive);
      if (!Number.isFinite(before) || !Number.isFinite(after) || after <= 0) throw Error(failed);
      const tolerance = Math.max(1e-9, Math.abs(before) * Number.EPSILON * 64);
      if (after - before <= tolerance) {
        throw Error('Выдавливание не добавляет материал. Измените направление или расстояние.');
      }
    }
    return result;
  } catch (error) {
    result?.delete();
    if (error instanceof Error) throw error;
    throw Error(failed);
  } finally {
    check?.delete();
    operation?.delete();
    progress?.delete();
    prism.delete();
  }
}
