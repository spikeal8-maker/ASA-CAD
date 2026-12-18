import { fusionMeasurePanel } from './FusionMeasureState';
import { fusionMeasureEdgeAreaStore, resetFusionMeasureCommand } from './FusionMeasureEdgeArea';

/** Closes the Measure panel; an active edge/face command is cancelled first. */
export function closeFusionMeasurePanel(): void {
  if (fusionMeasureEdgeAreaStore.snapshot().mode !== 'none') resetFusionMeasureCommand();
  fusionMeasurePanel.close();
}

/** Shared Measure toggle: closes the panel (cancelling active edge/face mode) or opens it. */
export function toggleFusionMeasurePanel(): void {
  if (fusionMeasurePanel.isOpen() || fusionMeasureEdgeAreaStore.snapshot().mode !== 'none') {
    closeFusionMeasurePanel();
    return;
  }
  fusionMeasurePanel.open();
}
