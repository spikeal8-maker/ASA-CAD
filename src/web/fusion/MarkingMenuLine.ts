import { liveLineInteraction } from './LiveLineInteraction';

export interface LineMenuState {
  line: boolean;
  okEnabled: boolean;
  okReason: string;
}

/** Shared Line OK gating and accurate disabled reason for radial and list surfaces. */
export function lineMenuState(activeCommand: string | null | undefined): LineMenuState {
  if (activeCommand !== 'sketch.line') return { line: false, okEnabled: true, okReason: '' };
  const state = liveLineInteraction.getSnapshot();
  if (state.committing) {
    return { line: true, okEnabled: false, okReason: 'Построение отрезка ещё выполняется' };
  }
  if (!state.numericTextValid || state.error) {
    return {
      line: true, okEnabled: false,
      okReason: state.error ?? 'Исправьте значения длины и угла',
    };
  }
  return { line: true, okEnabled: true, okReason: '' };
}
