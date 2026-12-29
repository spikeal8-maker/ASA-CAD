import { sketchSupportErrors } from '../contracts/sketchSupport';
import type { CadCommand, CadCommandResult } from '../contracts/commands';
import type { CadPartDocument, CadStableReference } from '../contracts/document';
import { createCadId, type CadStableReferenceId } from '../contracts/ids';
import type { CadReferenceCaptureRequest, CadRuntimeAdapter, CadRuntimeRequest } from '../contracts/runtime';
import { applySketchGrowthCommand, getSketchGrowthCommandAvailability } from './commands/SketchCommandHandlers';
import { applyFeature, featureExecutionAvailability } from './commands/PartFeatures';
import { errorResult, supersededResult } from './CadCommandOutcome';
import { pushRollbackFrame, type CadCheckpointHost } from './CadHistoryFrames';

export async function captureStableReference(
  runtime: CadRuntimeAdapter, part: CadPartDocument, input: CadReferenceCaptureRequest, ownership: CadRuntimeRequest,
): Promise<CadStableReference> {
  const captured = await runtime.captureReference(part, input, ownership);
  if (input.semanticRole === 'sketch-support-face' &&
      (input.kind !== 'face' || captured.locator.kind !== 'face' || captured.locator.surf !== 'plane')) {
    throw Error(captured.locator.surf === 'cylinder' ? sketchSupportErrors.cylinder : sketchSupportErrors.curved);
  }
  return {
    id: createCadId<CadStableReferenceId>('ref'),
    ownerFeatureId: captured.ownerFeatureId, semanticRole: captured.semanticRole,
    locator: structuredClone(captured.locator),
  };
}

/** Capture against the live B-Rep. Failed picks and invalid parameters never enter history or invalidate redo. */
export async function referencedFeature(
  host: CadCheckpointHost, runtime: CadRuntimeAdapter, owner: CadRuntimeRequest,
  requests: CadReferenceCaptureRequest[], build: (refs: CadStableReferenceId[]) => CadCommand,
  rebuild: () => Promise<CadCommandResult>,
): Promise<CadCommandResult> {
  const part = host.document;
  const current = () => host.document === part && owner.isCurrent();
  try {
    if (part.kind !== 'part' || !part.bodies.length) throw Error('Сначала постройте тело детали');
    const picks = structuredClone(requests);
    if (!['clean', 'warning'].includes(host.state.recompute.status)) {
      if (picks.length !== 1 || picks[0].semanticRole !== 'sketch-support-face') throw Error('Сначала перестройте деталь');
      const rebuilt = await rebuild();
      if (!current()) return supersededResult();
      if (!rebuilt.ok) return rebuilt;
    }
    const references: CadStableReference[] = [];
    for (const pick of picks) {
      references.push(await captureStableReference(runtime, part, pick, owner));
      if (!current()) return supersededResult();
    }
    const command = build(references.map(ref => ref.id));
    if (!current()) return supersededResult();
    const draft = structuredClone(part);
    draft.stableReferences.push(...references);
    let result: CadCommandResult;
    if (command.id === 'sketch.create') {
      const [support] = references;
      if (references.length !== 1 || support.id !== command.payload.support ||
          support.semanticRole !== 'sketch-support-face' || support.locator.kind !== 'face' ||
          support.locator.surf !== 'plane') throw Error('Для эскиза нужна одна плоская грань.');
      const admission = getSketchGrowthCommandAvailability(draft, command.id);
      if (!admission.enabled) throw Error(admission.reason ?? 'Создание эскиза недоступно');
      result = applySketchGrowthCommand(draft, command);
    } else {
      if (command.id !== 'feature.fullFillet' && command.id !== 'feature.fillet' && command.id !== 'feature.chamfer'
          && command.id !== 'feature.editFaces' && command.id !== 'feature.facePrism'
          && command.id !== 'feature.shell' && command.id !== 'feature.draft') {
        throw Error('Операция не поддерживает ссылки на грани и рёбра');
      }
      const ids = command.payload.references;
      if (!ids || ids.length !== references.length || references.some(ref => !ids.includes(ref.id))) {
        throw Error('Неверный набор ссылок операции');
      }
      const admission = featureExecutionAvailability(draft, command);
      if (!admission.enabled) throw Error(admission.reason ?? 'Операция недоступна');
      result = applyFeature(draft, command);
    }
    if (result.ok && result.changed) {
      const before = structuredClone(part);
      Object.assign(part, draft);
      // The captured references already belong to this command, never absorb an earlier capture frame.
      host.lastRollback = null;
      pushRollbackFrame(host, before);
    }
    return result;
  } catch (error) {
    return current() ? errorResult(error) : supersededResult();
  }
}
