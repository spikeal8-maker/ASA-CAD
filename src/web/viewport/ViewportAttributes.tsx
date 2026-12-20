import type { CadViewportProps } from '../CadViewport';

export function viewportAttributes({model,selectionMode,pickedFaces,selectedPick,selectedBodyId,referenceKey,selectedPlane}:
  Pick<CadViewportProps, 'model'|'selectionMode'|'pickedFaces'|'selectedPick'|'selectedBodyId'|'selectedPlane'> & {referenceKey:string}) {
  const bounds = model
    ? [model.bounds.minX, model.bounds.minY, model.bounds.minZ, model.bounds.maxX, model.bounds.maxY, model.bounds.maxZ].join(',')
    : '';

  return {
    'data-runtime-revision': model?.runtimeRevision ?? '',
    'data-selection-mode': selectionMode,
    'data-selected-faces': pickedFaces?.length,
    'data-selected-surface': selectedPick?.kind ?? '',
    'data-picked-index': selectedPick?.faceIndex ?? selectedPick?.segmentIndex ?? '',
    'data-selected-body-id': selectedBodyId ?? '',
    'data-bounds': bounds,
    'data-reference-planes': referenceKey,
    'data-selected-plane': selectedPlane ?? '',
  };
}
