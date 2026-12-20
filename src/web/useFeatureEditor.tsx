import {useContext} from 'react';
import type {CadFeature} from '../contracts/document';
import {holeWizard} from './fusion/HoleWizard';
import {ModelSceneContext} from './viewport/ProfileScene';
import {editableExtrusion} from './ExtrusionHistory';

/** The browser, timeline and part tree open one shared parameter editor. */
export function useFeatureEditor() {
  const scene = useContext(ModelSceneContext);
  const command = scene?.panel.extrude;
  const canEdit = (feature: CadFeature) => !!scene && !scene.shell.activeCommand &&
    !scene.tree.activeSketchId && holeWizard.snapshot().stage !== 'cut' && editableExtrusion(feature);
  return {
    editingId: command?.editingId ?? null,
    canEdit,
    edit(feature: CadFeature) {
      if (canEdit(feature)) command?.edit(feature);
    },
  };
}
