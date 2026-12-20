import { useCallback, useState } from 'react';
import type { CadPlaneName } from '../contracts/commands';
import type { CadBodyId } from '../contracts/ids';
import type { CadViewportPick } from '../contracts/render';

export interface PartSelectionTarget {
  pick?: CadViewportPick;
  bodyId?: CadBodyId | null;
  plane?: CadPlaneName;
}

/** A viewport pick also identifies its parent in the tree until a tool starts.
 * Tree-only body selection has no implicit face, and datums clear both. */
export function usePartSelectionTargets(clearSketchEntitySelection: () => void) {
  const [selectedPick, setSelectedPick] = useState<CadViewportPick | null>(null);
  const [selectedBodyId, setSelectedBodyId] = useState<CadBodyId | null>(null);
  const [selectedPlane, setSelectedPlane] = useState<CadPlaneName | null>(null);

  const select = useCallback((target: PartSelectionTarget) => {
    clearSketchEntitySelection();
    setSelectedPick(target.pick ?? null);
    setSelectedBodyId(target.bodyId ?? null);
    setSelectedPlane(target.plane ?? null);
  }, [clearSketchEntitySelection]);

  return { selectedPick, setSelectedPick, selectedBodyId, setSelectedBodyId, selectedPlane, select };
}
