import type { CadApplication } from '../../contracts/application';
import { serializeCadDocument, type CadDocument } from '../../contracts/document';
import type { CadViewportPick } from '../../contracts/render';
import { fusionChamferStore } from './FusionChamferState';

export interface FusionChamferCommitContext {
  app: CadApplication;
  document: Readonly<CadDocument>;
  selectedPick: CadViewportPick | null;
  done(message: string): void;
  report(message: string): void;
}

async function rollbackToSnapshot(app: CadApplication, beforeSnapshot: string): Promise<boolean> {
  if (serializeCadDocument(app.getDocument()) === beforeSnapshot) return true;
  try {
    if (app.discardLastChange) await app.discardLastChange();
    else await app.undo();
  } catch {
    return false;
  }
  return serializeCadDocument(app.getDocument()) === beforeSnapshot;
}

/** Equal-distance chamfer commit over the shared application command and stable edge capture. */
export async function commitFusionChamfer(context: FusionChamferCommitContext): Promise<void> {
  if (fusionChamferStore.snapshot().busy) return;
  const { distance } = fusionChamferStore.snapshot();
  if (!Number.isFinite(distance) || distance <= 0) {
    const message = 'Расстояние фаски должно быть больше 0';
    fusionChamferStore.fail(message);
    context.report(message);
    return;
  }
  const current = context.app.getDocument();
  if (current.kind !== 'part') {
    const message = 'Фаска доступна только для детали';
    fusionChamferStore.fail(message);
    context.report(message);
    return;
  }
  const pick = context.selectedPick;
  if (pick?.kind !== 'edge' || !pick.sourceFeatureId) {
    const message = 'Выберите ребро модели для фаски';
    fusionChamferStore.fail(message);
    context.report(message);
    return;
  }
  const beforeSnapshot = serializeCadDocument(current);
  fusionChamferStore.setError(null);
  fusionChamferStore.setBusy(true);
  try {
    const referenceId = await context.app.captureReference({
      kind: 'edge',
      sourceFeatureId: pick.sourceFeatureId,
      point: [...pick.point] as [number, number, number],
      semanticRole: 'chamfer-edge',
    });
    const feature = await context.app.execute({
      id: 'feature.chamfer',
      payload: { references: [referenceId], distance },
    });
    if (!feature.ok) {
      const message = feature.error?.message ?? 'Не удалось создать фаску';
      const restored = await rollbackToSnapshot(context.app, beforeSnapshot);
      const full = message + (restored ? '' : ' · откат не подтверждён');
      fusionChamferStore.fail(full);
      context.report(full);
      return;
    }
    context.report('Перестроение фаски…');
    const rebuild = await context.app.execute({ id: 'document.rebuild', payload: {} });
    if (!rebuild.ok) {
      const message = rebuild.error?.message ?? 'Ошибка перестроения фаски';
      const restored = await rollbackToSnapshot(context.app, beforeSnapshot);
      const full = message + (restored ? '' : ' · откат не подтверждён');
      fusionChamferStore.fail(full);
      context.report(full);
      return;
    }
    fusionChamferStore.finish();
    context.done(`Фаска ${distance} мм построена локально`);
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (serializeCadDocument(context.app.getDocument()) !== beforeSnapshot) {
      const restored = await rollbackToSnapshot(context.app, beforeSnapshot);
      if (!restored) message += ' · откат не подтверждён';
    }
    fusionChamferStore.fail(message);
    context.report(message);
  } finally {
    if (fusionChamferStore.snapshot().busy) fusionChamferStore.setBusy(false);
  }
}
