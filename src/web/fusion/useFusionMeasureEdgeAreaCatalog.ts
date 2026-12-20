import type { usePartSketchWorkspace } from '../usePartSketchWorkspace';
import { beginFusionMeasureEdgeArea } from './FusionMeasureEdgeArea';

type PartSketchWorkspace = ReturnType<typeof usePartSketchWorkspace>;

/** Shared Measure edge length / face area availability with honest disabled reasons. */
export function useFusionMeasureEdgeAreaCatalog(workspace: PartSketchWorkspace, editorMode: string) {
  const reason = (label: string) => editorMode !== 'fusion' && editorMode !== 'kompas' ? `${label} доступна в КОМПАС и Fusion`
    : !workspace.part ? `${label} доступна только для детали`
    : workspace.activeWorkspace === 'sketch' || workspace.sketch ? 'Завершите редактирование эскиза'
    : !workspace.part.bodies.length ? 'Сначала постройте тело'
    : workspace.activeCommand ? 'Завершите текущую операцию' : undefined;
  const measureEdgeDisabledReason = reason('Длина ребра');
  const measureAreaDisabledReason = reason('Площадь');
  return {
    canMeasureEdge: !measureEdgeDisabledReason,
    canMeasureArea: !measureAreaDisabledReason,
    measureEdgeDisabledReason,
    measureAreaDisabledReason,
    beginEdge: () => beginFusionMeasureEdgeArea('edge'),
    beginArea: () => beginFusionMeasureEdgeArea('face'),
  };
}
