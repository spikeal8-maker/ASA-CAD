import type { CadCommandMap } from '../contracts/commands';
import type { CadViewportPick } from '../contracts/render';
import { cutAvailability } from './PartFeatureAvailability';
import { findSketch, partDocument } from './PartSketchWorkspaceModel';
import { resolveEffectivePartSketch, useSelectedPartSketchId } from './PartSketchSelection';
import { cutExtrudeOptionStore, cutExtrudeValidation, useCutExtrudeOptions } from './CutExtrudeOptions';
import { holeWizard } from './fusion/HoleWizard';
import type { ExtrudeOperationControllerOptions } from './useExtrudeOperationController';
import type { PartSketchSelectionMode } from './PartSketchWorkspaceTypes';
import { usePartChamferController } from './usePartChamferController';
import { usePartMeasureController } from './usePartMeasureController';

interface CutOperationOptions extends ExtrudeOperationControllerOptions {
  rebuild(progress: string, failure: string, done: string): Promise<void>;
  selectedPick: CadViewportPick | null;
  renderModelAvailable: boolean;
  beginPartSelection(mode: PartSketchSelectionMode): void;
}

/** Cut shares the same current solved-profile admission at render, begin and commit. */
export function useCutOperationController(options: CutOperationOptions) {
  usePartChamferController(options);
  usePartMeasureController(options);
  const cutOptions = useCutExtrudeOptions(options.profile);
  useSelectedPartSketchId(options.document);
  function inspect() {
    const part = partDocument(options.app.getDocument());
    const fallback = findSketch(part, options.sketch?.id ?? null);
    const sketch = part
      ? resolveEffectivePartSketch(part, options.activeSketchId, fallback)
      : fallback;
    const wizard = holeWizard.snapshot();
    if (wizard.stage === 'cut' && wizard.documentId === part?.documentId && wizard.holeSketchId !== sketch?.id) {
      return {sketch, availability:{enabled:false,reason:'Выберите эскиз отверстия в дереве'}};
    }
    const availability = options.activeSketchId
      ? {enabled:false, reason:'Завершите эскиз перед вырезанием'}
      : cutAvailability(part, sketch, options.profile.getSnapshot());
    return { sketch, availability };
  }
  const current = inspect().availability;

  function begin() {
    const check = inspect().availability;
    if (!check.enabled) {
      options.setNotice(check.reason ?? 'Вырез недоступен');
      return;
    }
    cutExtrudeOptionStore(options.profile).reset();
    options.setActiveCommand('part.cutExtrude');
    options.setPanel('parameters');
    options.clearTransientSelection();
    options.setNotice('Настройте вырез: «Через всё» или «На глубину»');
  }

  async function commit() {
    const { sketch, availability } = inspect();
    if (!sketch || !availability.enabled) {
      options.setNotice(availability.reason ?? 'Вырез недоступен');
      return;
    }
    const selected = cutOptions.store.getSnapshot();
    const invalid = cutExtrudeValidation(selected.end, selected.distance) ?? selected.error;
    if (invalid) {
      options.setNotice(invalid);
      return;
    }
    const blind = selected.end === 'blind';
    const originPlane = sketch.support === 'XY' || sketch.support === 'XZ' || sketch.support === 'YZ';
    const anchor: 'profile' | 'support' = originPlane ? 'profile' : 'support';
    let hole: CadCommandMap['feature.cutExtrude']['hole'];
    try {
      hole = holeWizard.cutModifier(sketch, blind ? selected.distance : undefined) ?? undefined;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      options.setNotice(message);
      cutExtrudeOptionStore(options.profile).set({ error: message });
      return;
    }
    const payload: CadCommandMap['feature.cutExtrude'] = blind
      ? { sketchId: sketch.id, end: 'blind', distance: selected.distance, anchor, ...(hole ? { hole } : {}) }
      : { sketchId: sketch.id, end: 'through-all', ...(hole ? { anchor, hole } : {}) };
    const feature = await options.app.execute({ id: 'feature.cutExtrude', payload });
    if (!feature.ok) {
      const message = feature.error?.message ?? 'Не удалось построить вырезание';
      options.setNotice(message);
      cutExtrudeOptionStore(options.profile).set({ error: message });
      return;
    }
    await (blind
      ? options.rebuild('Перестроение выреза на глубину…', 'Ошибка перестроения выреза', 'Глухой вырез построен локально')
      : options.rebuild('Перестроение сквозного выреза…', 'Ошибка перестроения выреза', 'Сквозной вырез построен локально'));
    if (options.app.getState().recompute.status === 'error') {
      const message = options.app.getState().recompute.message ?? 'Ошибка перестроения выреза';
      const discard = options.app.discardLastChange;
      const rolled = discard ? await discard.call(options.app) : await options.app.undo();
      const error = rolled.ok && rolled.changed
        ? message
        : `${message}; откат не выполнен: ${rolled.error?.message ?? 'неизвестная ошибка'}`;
      options.setNotice(error);
      cutExtrudeOptionStore(options.profile).set({ error });
    }
  }

  return { canStart: current.enabled, disabledReason: current.reason, begin, commit };
}
