import type { CadApplication } from '../../contracts/application';
import type { CadCommandMap } from '../../contracts/commands';
import type { CadDocument, CadPoint2, CadSketch, CadSketchLineEntity } from '../../contracts/document';
import { serializeCadDocument } from '../../contracts/document';
import type { CadSketchEntityId, CadSketchId } from '../../contracts/ids';
import type { CadSketchSolveSnapshot } from '../../application/SketchSolveSession';
import type { LiveLineEndpointReference, LiveLineSnapshot, LiveLineSnap } from './LiveLineInteraction';
import { MIN_LINE_LENGTH, POINT_TOLERANCE, copyPoint, distance, finitePoint, parseNumeric } from './LiveLineGeometry';

/** Build the single atomic sketch.line payload (line + relations + length dimension). */
export function lineCommandPayload(input: {
  sketchId: CadSketchId;
  current: LiveLineSnapshot;
  from: CadPoint2;
  to: CadPoint2;
  snap: LiveLineSnap | null;
  endReference: LiveLineEndpointReference | null;
}): CadCommandMap['sketch.line'] {
  const { sketchId, current, from, to, snap, endReference } = input;
  const orientation: 'horizontal' | 'vertical' | undefined = snap && Math.abs(to[1] - from[1]) <= POINT_TOLERANCE
    ? 'horizontal'
    : snap && Math.abs(to[0] - from[0]) <= POINT_TOLERANCE ? 'vertical' : undefined;
  const dimensionLength = current.lengthEdited || current.lengthLocked
    ? parseNumeric(current.lengthText) : null;
  const payload: CadCommandMap['sketch.line'] = { sketchId, from, to };
  if (current.fromReference) payload.coincidentFrom = current.fromReference;
  if (endReference) payload.coincidentTo = endReference;
  if (orientation) payload.orientation = orientation;
  if (dimensionLength !== null) payload.lengthDimension = dimensionLength;
  return payload;
}

export function collectLineRelations(
  document: Readonly<CadDocument>, sketch: CadSketch,
  beforeConstraintIds: ReadonlySet<string>, beforeDimensionIds: ReadonlySet<string>,
) {
  const constraintsById = document.kind === 'part'
    ? new Map(document.constraints.map(item => [item.id, item])) : null;
  const coincidentIds: string[] = [];
  let orientationConstraintId: string | null = null;
  for (const constraintId of sketch.constraintIds) {
    if (beforeConstraintIds.has(constraintId)) continue;
    const constraint = constraintsById?.get(constraintId);
    if (constraint?.type === 'coincident') coincidentIds.push(constraintId);
    else if (constraint?.type === 'horizontal' || constraint?.type === 'vertical') orientationConstraintId = constraintId;
  }
  const lengthDimensionId = sketch.dimensionIds.find(dimensionId => !beforeDimensionIds.has(dimensionId)) ?? null;
  return { coincidentIds, orientationConstraintId, lengthDimensionId };
}

export function solveLineGeometry(
  solved: Readonly<CadSketchSolveSnapshot>, sketchId: CadSketchId,
  entityId: CadSketchEntityId, firstId: CadSketchEntityId,
) {
  if (solved.status !== 'solved' || solved.converged !== true || solved.sketchId !== sketchId) {
    const diagnostic = solved.diagnostics.find(item => item.severity === 'error')?.message;
    throw new Error('Решение эскиза не завершено' + (diagnostic ? ': ' + diagnostic : ''));
  }
  const solvedLine = solved.previewEntities.find(
    (item): item is CadSketchLineEntity => item.id === entityId && item.type === 'line',
  );
  const solvedFirst = solved.previewEntities.find(
    (item): item is CadSketchLineEntity => item.id === firstId && item.type === 'line',
  );
  if (!solvedLine || !solvedFirst || !finitePoint(solvedLine.data.from)
    || !finitePoint(solvedLine.data.to) || !finitePoint(solvedFirst.data.from)
    || distance(solvedLine.data.from, solvedLine.data.to) <= MIN_LINE_LENGTH) {
    throw new Error('Решение не содержит корректные конечные точки созданной цепочки');
  }
  return {
    from: copyPoint(solvedLine.data.from),
    to: copyPoint(solvedLine.data.to),
    firstFrom: copyPoint(solvedFirst.data.from),
  };
}

export const lineDocumentSnapshot = (document: Readonly<CadDocument>): string => serializeCadDocument(document);

/** Roll back only when the exact committed document is still current. */
export async function rollbackLineCommit(
  app: CadApplication, committedDocument: Readonly<CadDocument>, committedSnapshot: string,
): Promise<boolean> {
  if (app.getDocument() !== committedDocument || lineDocumentSnapshot(app.getDocument()) !== committedSnapshot) {
    return false;
  }
  try {
    if (app.discardLastChange) await app.discardLastChange();
    else await app.undo();
  } catch {
    return false;
  }
  return app.getDocument() !== committedDocument;
}
