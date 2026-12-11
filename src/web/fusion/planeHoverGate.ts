import type { ViewportSelectionSnapshot } from '../viewport/ViewportSelectionController';

/**
 * Fusion parity: origin planes must not react to a plain hover. The reference
 * layer paints both an outline and a translucent fill, so the whole hover
 * candidate has to be dropped — not just the outline — unless a command is
 * explicitly asking for a sketch plane.
 */
export function gatePlaneHover(
  snapshot: Readonly<ViewportSelectionSnapshot>,
  planePickActive: boolean,
): Readonly<ViewportSelectionSnapshot> {
  if (planePickActive) return snapshot;
  if (snapshot.hoverCandidate?.kind !== 'base-plane') return snapshot;
  return { ...snapshot, hoverCandidate: null } as Readonly<ViewportSelectionSnapshot>;
}
