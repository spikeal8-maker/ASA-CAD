import type { CadFeature, CadPartDocument } from '../contracts/document';
import { evaluateFullFillet } from './OpenCascadeFullFillet';
import { resolveFilletReferenceEdge } from './OpenCascadeReferenceResolver';

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
  return value;
}

/** Equal-distance fillet/chamfer evaluation over persisted stable edge references. */
export function evaluateEdgeBlend(
  oc: any,
  target: any,
  feature: CadFeature,
  part: CadPartDocument,
  featureShapes: ReadonlyMap<string, any>,
): any {
  if (feature.type === 'full-fillet') return evaluateFullFillet(oc, target, feature, part, featureShapes);
  const chamfer = feature.type === 'chamfer';
  const value = chamfer
    ? finiteNumber(feature.parameters.distance, `${feature.name}.distance`)
    : finiteNumber(feature.parameters.radius, `${feature.name}.radius`);
  if (value <= 0) throw new Error(`${feature.name}: ${chamfer ? 'distance' : 'radius'} must be positive`);
  if (feature.inputReferences.length === 0) throw new Error(`${feature.name}: no stable edge references`);

  const operation = chamfer
    ? new oc.BRepFilletAPI_MakeChamfer(target)
    : new oc.BRepFilletAPI_MakeFillet(target, oc.ChFi3d_FilletShape?.ChFi3d_Rational ?? 0);

  try {
    for (const referenceId of feature.inputReferences) {
      const reference = part.stableReferences.find((item) => item.id === referenceId);
      if (!reference) throw new Error(`${feature.name}: missing stable reference ${referenceId}`);
      const edge = resolveFilletReferenceEdge(oc, target, reference, feature.name, featureShapes);
      try { operation.Add_2(value, edge); } finally { edge.delete(); }
    }
    const progress = new oc.Message_ProgressRange_1();
    try { operation.Build(progress); } finally { progress.delete(); }
    if (!operation.IsDone()) {
      throw new Error(`${feature.name}: OpenCascade ${chamfer ? 'chamfer' : 'fillet'} failed`);
    }
    return operation.Shape();
  } finally {
    operation.delete();
  }
}
