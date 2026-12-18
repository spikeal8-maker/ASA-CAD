import type { CadFeature, CadPartDocument } from '../contracts/document';
import { resolveShellReferenceFace } from './OpenCascadeReferenceResolver';

function shellThickness(value: unknown, featureName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${featureName}: thickness must be a finite number`);
  }
  if (value <= 0) throw new Error(`${featureName}: thickness must be positive`);
  return value;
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
    if (!operation.IsDone()) throw new Error(`${feature.name}: OpenCascade shell failed`);
    offsetShape = operation.Shape();
    if (!offsetShape) throw new Error(`${feature.name}: OpenCascade shell produced no shape`);
    if (open) {
      const result = offsetShape;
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
    if (!cut.IsDone()) throw new Error(`${feature.name}: OpenCascade closed shell failed`);
    const result = cut.Shape();
    if (!result) throw new Error(`${feature.name}: OpenCascade closed shell produced no shape`);
    return result;
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error(`${feature.name}: OpenCascade shell failed`);
  } finally {
    cut?.delete?.();
    offsetShape?.delete?.();
    progress.delete?.();
    operation.delete?.();
    faces.delete?.();
  }
}
