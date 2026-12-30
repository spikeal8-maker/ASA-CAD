import { serializeCadDocument, type CadFeature, type CadPartDocument } from '../contracts/document';
import type { CadSketch } from '../contracts/sketch';
import type { ExtrudeOperationControllerOptions } from './useExtrudeOperationController';
import type { CutExtrudeOptionSnapshot } from './CutExtrudeOptions';
import type {PrismLimits} from '../contracts/PrismLimits';

export function editableExtrusion(feature: CadFeature): boolean {
  const p = feature.parameters;
  if (feature.suppressed || !p.sketchId) return false;
  if (feature.type === 'extrude') return p.start === undefined;
  return feature.type === 'cut-extrude' && p.start === undefined &&
    [p.hole,p.bottom,p.coneAngle,p.entrySide,p.entryPosition].every(v => v === undefined);
}

/** Rebuild the same history slot, including its downstream dependencies.
 * Only roll back our own pending revision, never the next user command. */
export async function applyExtrusionEdit(
  options: ExtrudeOperationControllerOptions, part: CadPartDocument, target: CadFeature,
  sketch: Readonly<CadSketch>, size: number, reverse: boolean, symmetric: boolean,
  cut: CutExtrudeOptionSnapshot,
  profileValues?: Record<string,number>,
  limits?:PrismLimits,
) {
  const {app} = options;
  const stale = 'Операция изменилась. Выберите её заново в дереве.';
  if (part !== app.getDocument() || !part.features.includes(target) ||
      !editableExtrusion(target) || sketch.id !== target.parameters.sketchId) throw Error(stale);
  const editId = target.id, sketchId = sketch.id;
  // The core preserves an existing blind cut's exact anchor, including legacy omissions.
  const result = target.type === 'extrude'
    ? await app.execute({id:'feature.extrude',payload:{editId,sketchId,distance:size,reverse,symmetric,profileValues,
        ...limits?{backDistance:0,...limits}:{}}})
    : await app.execute({id:'feature.cutExtrude',payload:cut.end === 'blind'
      ? {editId,sketchId,end:'blind',distance:cut.distance,profileValues}
      : {editId,sketchId,end:'through-all',profileValues}});
  if (!result.ok) throw Error(result.error?.message ?? 'Не удалось изменить операцию');
  if (part !== app.getDocument()) throw Error(stale);
  if (!result.changed) return;
  const pending = serializeCadDocument(part);
  const rebuild = await app.execute({id:'document.rebuild',payload:{}});
  if (part !== app.getDocument()) throw Error(stale);
  if (!rebuild.ok) {
    if (rebuild.error?.code === 'CAD_OPERATION_SUPERSEDED' || serializeCadDocument(part) !== pending) throw Error(stale);
    const rollback = await (app.discardLastChange?.() ?? app.undo());
    if (!rollback.ok || !rollback.changed) throw Error('Не удалось восстановить предыдущие параметры');
    throw Error(rebuild.error?.message ?? 'Не удалось перестроить деталь');
  }
}
