import type { CadUiActionBinding } from './CadUiAction';

export function cadUiBinding(
  execute: () => void | Promise<void>,
  enabled = true,
  disabledReason?: string,
  checked?: boolean,
): CadUiActionBinding {
  return checked === undefined
    ? { execute, enabled, disabledReason }
    : { execute, enabled, disabledReason, checked };
}
