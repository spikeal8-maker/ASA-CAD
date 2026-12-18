import type { CadUiActionBinding } from '../CadUiAction';
import type { M2CadUiActionHandlers, M2CadUiActionState } from '../M2CadUiActionTypes';
import { cadUiBinding } from '../CadUiBinding';

/** Shared typed bindings for read-only Measure Edge Length and Face Area. */
export function measureEdgeAreaActionBindings(
  handlers: M2CadUiActionHandlers,
  state: M2CadUiActionState,
): Record<'part.measureEdge' | 'part.measureArea', CadUiActionBinding | undefined> {
  return {
    'part.measureEdge': handlers.measureEdge
      ? cadUiBinding(handlers.measureEdge, !!state.canMeasureEdge, state.measureEdgeDisabledReason ?? 'Длина ребра недоступна')
      : undefined,
    'part.measureArea': handlers.measureArea
      ? cadUiBinding(handlers.measureArea, !!state.canMeasureArea, state.measureAreaDisabledReason ?? 'Площадь недоступна')
      : undefined,
  };
}
