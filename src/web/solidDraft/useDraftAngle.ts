import { useEffect, useSyncExternalStore } from 'react';
import type { CadPartDocument } from '../../contracts/document';
import type { CadViewportPick } from '../../contracts/render';
import type { CadPlaneName } from '../../contracts/commands';
import type { PartSketchWorkspace } from '../PartCadUiActionCatalogTypes';
import type { CadUiActionBinding } from '../CadUiAction';
import { closeFusionShell, sessionForDocument } from '../fusion/FusionShellSession';
import { closeFusionBox } from '../fusion/FusionBoxSession';
import { closeFusionRevolve } from '../fusion/FusionRevolveSession';
import { closeFusionMeasurePanel } from '../fusion/FusionMeasurePanelActions';
import { closeFusionParameters } from '../fusion/FusionParametersStore';

export interface DraftSettings {
  plane: CadPlaneName | 'face' | 'edge';
  target: CadViewportPick | null;
  fixed: CadViewportPick | null;
  picking: 'target' | 'fixed';
  angle: string;
  busy: boolean;
  error?: string;
}

const open = new WeakMap<CadPartDocument, DraftSettings>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
function show(part: CadPartDocument, settings: DraftSettings) {
  open.set(part, settings);
  listeners.forEach(listener => listener());
}
export function closeDraft(part: CadPartDocument | null) {
  if (part && open.delete(part)) listeners.forEach(listener => listener());
}
export function useDraftActive(part: CadPartDocument | null) {
  return useSyncExternalStore(subscribe, () => part && open.get(part), () => null);
}

export function useDraftAngle(
  workspace: PartSketchWorkspace, editorMode: string, blocked?: string,
): CadUiActionBinding & {edge:CadUiActionBinding} {
  const part = workspace.part ?? null;
  const checked = useSyncExternalStore(subscribe, () => !!part && open.has(part), () => false);
  useEffect(() => () => closeDraft(part), [part, editorMode]);
  const disabledReason = !part || !['fusion', 'kompas'].includes(editorMode) ? 'Откройте деталь в КОМПАС или Fusion'
    : workspace.sketch || workspace.activeWorkspace === 'sketch' ? 'Завершите редактирование эскиза'
    : workspace.activeCommand ? 'Завершите текущую операцию'
    : !part.bodies.some(body => body.visible) ? 'Сначала постройте видимое тело' : blocked;
  useEffect(() => { if (disabledReason) closeDraft(part); }, [disabledReason, part]);
  const begin=(edge:boolean)=>{
      if (!part || disabledReason || open.has(part)) return;
      closeFusionBox(part);
      closeFusionShell(part);
      closeFusionRevolve(part);
      closeFusionParameters(part);
      closeFusionMeasurePanel();
      const pick = workspace.selectedPick;
      workspace.clearTransientSelection();
      show(part, {
        plane: edge?'edge':'XY', angle: '5', picking: edge&&pick?.kind==='face'?'fixed':'target', fixed: null, busy: false,
        target: pick?.kind === 'face' && pick.sourceFeatureId ? pick : null,
      });
  };
  const common={enabled:!disabledReason,disabledReason,checked};
  return {...common,execute:()=>begin(false),edge:{...common,execute:()=>begin(true)}};
}

export function updateDraft(part: CadPartDocument, fields: Partial<DraftSettings>) {
  const settings = open.get(part);
  if (settings && !settings.busy) show(part, { ...settings, error: undefined, ...fields });
}

export async function commitDraft(part: CadPartDocument) {
  const settings = open.get(part);
  if (!settings || settings.busy) return;
  const app = sessionForDocument(part)?.app;
  if (!app?.executeReferenced || !app.discardLastChange || app.getDocument() !== part) {
    return updateDraft(part, { error: 'Документ изменился. Выберите грани заново' });
  }
  const { target, fixed, plane } = settings;
  const angle = Number(settings.angle);
  const source = part.features.filter(item => !item.suppressed).at(-1);
  const picks = plane === 'face'||plane==='edge' ? [target, fixed] : [target];
  if (!source || picks.some(pick => pick?.sourceFeatureId !== source.id)) {
    return updateDraft(part, { error: 'Модель изменилась. Выберите грани заново' });
  }
  show(part, { ...settings, busy: true, error: undefined });
  let pending: string | undefined;
  try {
    const result = await app.executeReferenced(picks.map((pick, i) => ({
      sourceFeatureId:source.id,point:pick!.point,kind:i&&plane==='edge'?'edge':'face',semanticRole:i?'draft-fixed':'draft-side',
    })), references => ({ id: 'feature.draft', payload: { angle, plane, references } }));
    if (!result.ok || !result.changed) throw Error(result.error?.message ?? 'Не удалось создать уклон');
    pending = result.createdIds?.[0];
    const built = await app.execute({ id: 'document.rebuild', payload: {} });
    if (!built.ok) throw Error(built.error?.message ?? 'Уменьшите угол или выберите иную опорную плоскость');
    closeDraft(part);
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : 'Не удалось построить уклон';
    if (sessionForDocument(part)?.app !== app || app.getDocument() !== part) return;
    if (!pending) {
      if (open.has(part)) show(part, { ...settings, error });
      return;
    }
    if (part.features.at(-1)?.id !== pending) return closeDraft(part);
    const reopen = open.has(part);
    const restored = await app.discardLastChange().catch(() => null);
    const previous = app.getDocument();
    closeDraft(part);
    if (reopen && previous.kind === 'part' && previous.documentId === part.documentId) {
      show(previous, { ...settings, error: restored?.ok ? error : 'Не удалось восстановить деталь. Проверьте дерево модели' });
    }
  }
}
