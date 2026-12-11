import type { ViewportSelectionSnapshot } from './ViewportSelectionController';

/**
 * Plane hover gating shared by every surface.
 *
 * The reference layer paints an outline and a translucent fill, so a plain
 * hover over hidden origin planes must not publish a hover candidate unless a
 * command is explicitly asking for a plane. State is module-scoped because the
 * WebGL layer has no React context; each shell drives it from its active
 * command.
 */
let planeHoverEnabled = false;
const listeners = new Set<() => void>();

export function setPlaneHoverEnabled(enabled: boolean): void {
  if (planeHoverEnabled === enabled) return;
  planeHoverEnabled = enabled;
  listeners.forEach((listener) => listener());
}

export function subscribePlaneHover(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isPlaneHoverEnabled(): boolean {
  return planeHoverEnabled;
}

export function gatePlaneHover(
  snapshot: Readonly<ViewportSelectionSnapshot>,
  enabled: boolean = planeHoverEnabled,
): Readonly<ViewportSelectionSnapshot> {
  if (enabled) return snapshot;
  if (snapshot.hoverCandidate?.kind !== 'base-plane') return snapshot;
  return { ...snapshot, hoverCandidate: null } as Readonly<ViewportSelectionSnapshot>;
}
