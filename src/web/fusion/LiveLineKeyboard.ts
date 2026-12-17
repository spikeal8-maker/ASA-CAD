import type React from 'react';
import type { CadPoint2 } from '../../contracts/document';
import { liveLineInteraction } from './LiveLineInteraction';
import type { LiveLineNumericField } from './LiveLineInteraction';

const EPSILON = 1e-6;
const distance = (a: CadPoint2, b: CadPoint2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function focusLineStage(): void {
  document.querySelector<HTMLElement>('.live-workarea [data-testid="part-model-stage"]')?.focus({ preventScroll: true });
}

/** Native Enter / Marking Menu OK commits the preview, then exits Line. */
export async function acceptLiveLine(): Promise<void> {
  const state = liveLineInteraction.getSnapshot();
  if (!state.active || state.committing) return;
  focusLineStage();
  if (!state.from || !state.to || distance(state.from, state.to) <= EPSILON) {
    if (state.numericTextValid && !state.lengthEdited && !state.angleEdited) liveLineInteraction.exitTool();
    return;
  }
  if (await liveLineInteraction.commitPreview()) liveLineInteraction.exitTool();
}

/** Capture before App's numeric-view shortcuts and unconditional Escape handler. */
export function handleLiveLineKey(event: React.KeyboardEvent<HTMLElement>): boolean {
  const state = liveLineInteraction.getSnapshot();
  if (!state.active) return false;
  const target = event.target instanceof Element ? event.target : null;
  // IME composition keys must reach editable inputs intact: never commit, lock or
  // exit, and never let a non-editable composing key reach global shortcuts.
  if (event.nativeEvent?.isComposing || event.nativeEvent?.keyCode === 229 || event.keyCode === 229) {
    if (!target?.closest('input,textarea,select,[contenteditable="true"]')) event.stopPropagation();
    return false;
  }
  if (target?.closest('[role="menu"]')) return false;
  const field = target?.getAttribute('data-line-numeric-field') as LiveLineNumericField | null;
  const unrelatedInput = target?.closest('input,textarea,select,[contenteditable="true"]') && !field;
  if (unrelatedInput || (target?.closest('button,[role="button"]') && event.key !== 'Escape')) return false;
  const consume = () => { event.preventDefault(); event.stopPropagation(); };
  if (event.key === 'Escape') {
    consume(); focusLineStage(); liveLineInteraction.exitTool(); return true;
  }
  if (event.key === 'Enter' && !event.altKey) {
    consume();
    if (!event.repeat) void acceptLiveLine().catch(error => window.dispatchEvent(new CustomEvent('asa-live-error', { detail: String(error) })));
    return true;
  }
  if (event.key === 'Tab' && state.from && !event.ctrlKey && !event.metaKey && !event.altKey) {
    consume();
    const current = field ?? state.focusedField ?? 'length';
    const edited = current === 'length' ? state.lengthEdited : state.angleEdited;
    if (edited && !liveLineInteraction.lockNumeric(current)) return true;
    liveLineInteraction.focusNumeric(current === 'length' ? 'angle' : 'length');
    return true;
  }
  if (!field && state.from && !state.committing && !event.ctrlKey && !event.metaKey && !event.altKey
      && /^[0-9.,+\-]$/.test(event.key)) {
    consume();
    // Respect Tab even before the zero-length preview has shown its inputs.
    const numericField = state.focusedField ?? 'length';
    const input = event.currentTarget.querySelector<HTMLInputElement>(`[data-line-numeric-field="${numericField}"]`);
    input?.focus({ preventScroll: true });
    liveLineInteraction.focusNumeric(numericField);
    liveLineInteraction.setNumeric(numericField, event.key);
    return true;
  }
  return false;
}
