import type { CadFeature, CadPartDocument } from '../contracts/document';
import { resolveShellReferenceFace } from './OpenCascadeReferenceResolver';

function shellThickness(value: unknown, featureName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${featureName}: thickness must be a finite number`);
  }
  if (value <= 0) throw new Error(`${featureName}: thickness must be positive`);
  return value;
}

function shapeVolume(oc: any, shape: any): number {
  const properties = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.VolumeProperties_1(shape, properties, true, false, false);
    return properties.Mass();
  } finally {
    properties.delete?.();
  }
}

function shapeIsValid(oc: any, shape: any): boolean {
  const analyzer = new oc.BRepCheck_Analyzer(shape, true, false);
  try {
    return analyzer.IsValid_2();
  } finally {
    analyzer.delete?.();
  }
}

function validatedShell(oc: any, featureName: string, shape: any, targetVolume: number): any {
  if (!shape) throw new Error(`${featureName}: Оболочка не построена — операция OpenCascade не вернула тело`);
  const volume = shapeVolume(oc, shape);
  if (!Number.isFinite(volume) || volume <= 0) {
    throw new Error(`${featureName}: Оболочка не построена — нулевой объём результата`);
  }
  const tolerance = Math.max(1e-6, Math.abs(targetVolume) * 1e-7);
  if (targetVolume - volume <= tolerance) {
    throw new Error(`${featureName}: Оболочка не построена — объём тела не уменьшился`);
  }
  if (!shapeIsValid(oc, shape)) {
    throw new Error(`${featureName}: Оболочка не построена — некорректная геометрия результата`);
  }
  return shape;
}

/** Inward thick-solid shell; optional closing faces produce an open shell. */
export function evaluateShellFeature(
  oc: any,
  part: CadPartDocument,
  feature: CadFeature,
  target: any,
  featureShapes: ReadonlyMap<string, any>,
): any {
  const thickness = shellThickness(feature.parameters.thickness, feature.name);
  const targetVolume = shapeVolume(oc, target);
  const faces = new oc.TopTools_ListOfShape_1();
  const operation = new oc.BRepOffsetAPI_MakeThickSolid();
  const progress = new oc.Message_ProgressRange_1();
  let offsetShape: any = null;
  let cut: any = null;
  try {
    for (const referenceId of feature.inputReferences) {
      const reference = part.stableReferences.find((item) => item.id === referenceId);
      if (!reference) throw new Error(`${feature.name}: missing stable reference ${referenceId}`);
      const face = resolveShellReferenceFace(oc, target, reference, feature.name, featureShapes);
      try { faces.Append_1(face); } finally { face.delete?.(); }
    }
    const open = feature.inputReferences.length > 0;
    operation.MakeThickSolidByJoin(
      target, faces, -thickness, 1e-3,
      oc.BRepOffset_Mode.BRepOffset_Skin, false, false,
      oc.GeomAbs_JoinType.GeomAbs_Arc, false, progress,
    );
    operation.Build(progress);
    if (!operation.IsDone()) {
      throw new Error(`${feature.name}: Оболочка не построена — операция OpenCascade не завершена`);
    }
    offsetShape = operation.Shape();
    if (!offsetShape) throw new Error(`${feature.name}: Оболочка не построена — операция OpenCascade не вернула тело`);
    if (open) {
      const result = validatedShell(oc, feature.name, offsetShape, targetVolume);
      offsetShape = null;
      return result;
    }
    // With no closing face OpenCascade returns the inward offset solid, not a
    // walled shell; subtract it from the target to build the closed hollow body.
    const cutProgress = new oc.Message_ProgressRange_1();
    try {
      cut = new oc.BRepAlgoAPI_Cut_3(target, offsetShape, cutProgress);
      cut.Build(cutProgress);
    } finally {
      cutProgress.delete?.();
    }
    if (!cut.IsDone()) {
      throw new Error(`${feature.name}: Оболочка не построена — операция OpenCascade не завершена`);
    }
    const result = cut.Shape();
    return validatedShell(oc, feature.name, result, targetVolume);
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error(`${feature.name}: Оболочка не построена — операция OpenCascade не завершена`);
  } finally {
    cut?.delete?.();
    offsetShape?.delete?.();
    progress.delete?.();
    operation.delete?.();
    faces.delete?.();
  }
}
