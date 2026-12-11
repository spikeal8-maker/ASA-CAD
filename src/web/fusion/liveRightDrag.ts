import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

/** Pointer travel (px) above which a right-button gesture counts as a drag, not a click. */
const RIGHT_DRAG_THRESHOLD_PX = 4;

interface ContextPoint {
  x: number;
  y: number;
  selectionContext: boolean;
}

export type ContextDecision = 'pending' | 'open' | 'ignore';

export interface RightDragGate {
  onPointerDown(event: ReactPointerEvent): void;
  onPointerMove(event: ReactPointerEvent): void;
  /**
   * Resolve the marking-menu decision for a contextmenu event.
   * 'pending' means the button is still down (engines that fire contextmenu early):
   * remember the point and wait for the matching pointerup.
   */
  beginContext(point: ContextPoint): ContextDecision;
  /** Called on right-button pointerup; returns the deferred click point, or null after a drag. */
  finishGesture(): ContextPoint | null;
}

/**
 * Distinguishes a right-button drag (viewport orbit) from a right-button click
 * (marking menu) on every engine timing: contextmenu arrives after pointerup on
 * Windows Chrome and before it on Linux Chrome. The camera motion itself stays
 * owned by the shared OrbitControls instance.
 */
export function useRightDragGate(): RightDragGate {
  const gesture = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const endedDrag = useRef(false);
  const pending = useRef<ContextPoint | null>(null);
  return {
    onPointerDown(event) {
      if (event.button !== 2) {
        gesture.current = null;
        return;
      }
      gesture.current = { x: event.clientX, y: event.clientY, moved: false };
      endedDrag.current = false;
      pending.current = null;
    },
    onPointerMove(event) {
      const current = gesture.current;
      if (!current || !(event.buttons & 2)) return;
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > RIGHT_DRAG_THRESHOLD_PX) current.moved = true;
    },
    beginContext(point) {
      const current = gesture.current;
      if (current) {
        pending.current = point;
        return 'pending';
      }
      const dragged = endedDrag.current;
      endedDrag.current = false;
      return dragged ? 'ignore' : 'open';
    },
    finishGesture() {
      const current = gesture.current;
      if (!current) return null;
      gesture.current = null;
      endedDrag.current = current.moved;
      const point = pending.current;
      pending.current = null;
      return current.moved ? null : point;
    },
  };
}
