import React from 'react';
import { useHoleRollback } from './useHoleRollback';
import { sketchPlaneFrame, type CadPoint3 } from '../../contracts/sketchWorkplane';
import type { ParameterPanelProps } from '../ParameterPanelTypes';
import type { CadDocument } from '../../contracts/document';
import { holeWizard } from '../fusion/HoleWizard';
type Shell = { activeCommand?: string | null; cancelCommand(): void };

// Project the active KOMPAS document into the same wizard as Fusion. The
// application still owns all feature commands, history, and stable face IDs.
export function useKompasHole(shell: Shell, doc: CadDocument | null | undefined,
  panel: ParameterPanelProps | null, workspace: string | undefined, activeSketchId?: string | null) {
  const state = React.useSyncExternalStore(holeWizard.subscribe, holeWizard.snapshot);
  const part = doc?.kind === 'part' ? doc : null;
  const command = shell.activeCommand ?? null;
  React.useEffect(() => {
    holeWizard.sync({
      documentId: part?.documentId ?? null, activeWorkspace: workspace ?? 'solid',
      activeCommand: command, activeSketchId: activeSketchId ?? null, bodyCount: part?.bodies.length ?? 0,
      sketches: (part?.sketches ?? []).map(s => ({ id: s.id, entities: s.entities.map(e => ({
        id: e.id, type: e.type, diameter: e.type === 'circle' ? e.data.diameter : undefined,
        construction: e.type === 'line' ? e.data.construction : undefined,
      })) })),
      features: (part?.features ?? []).map(f => ({
        id: f.id, type: f.type, sketchId: (f.parameters as {sketchId?: string}).sketchId,
      })),
    });
  }, [part, workspace, command, activeSketchId]);
  // A face click supplies the initial centre in the support sketch's local frame.
  const base = React.useRef<CadPoint3 | null>(null);
  React.useEffect(() => {
    if (state.stage === 'idle') base.current = null;
    if (state.stage === 'support' && panel?.selectedPick?.kind === 'face') base.current = panel.selectedPick.point;
    if (!base.current || !part || state.stage !== 'circle' || command !== 'sketch.circle' || !panel) return;
    const support = part.sketches.find(s => s.id === state.holeSketchId)?.support;
    const ref = part.stableReferences.find(r => r.id === support)?.locator;
    if (!Array.isArray(ref?.axis) || ref.surf !== 'plane' || ref.axis.length !== 3) return;
    const point = base.current;
    const frame = sketchPlaneFrame(ref.axis as [number,number,number], point);
    const local = (dir: CadPoint3) => Number(dir.reduce((sum,n,i) => sum+n*(point[i]-frame.origin[i]),0).toFixed(4));
    panel.circleInput.change('x', String(local(frame.u)));
    panel.circleInput.change('y', String(local(frame.v)));
    base.current = null;
  }, [part, panel, command, state.stage, state.holeSketchId]);
  const open = state.stage !== 'idle' && state.documentId === part?.documentId;
  useHoleRollback(state, open, shell.cancelCommand);
  return open ? state : null;
}
