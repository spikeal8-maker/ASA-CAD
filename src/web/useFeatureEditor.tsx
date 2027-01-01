import {useContext} from 'react';
import type {CadFeature} from '../contracts/document';
import {holeWizard} from './fusion/HoleWizard';
import {ModelSceneContext} from './viewport/ProfileScene';
import {editableExtrusion} from './ExtrusionHistory';
import {AdditionalEditors} from './FeatureEditorScope';

/** The browser, timeline and part tree open one shared parameter editor. */
export function useFeatureEditor() {
  const scene = useContext(ModelSceneContext);
  const extra = useContext(AdditionalEditors);
  const command = scene?.panel.extrude;
  const canEdit = (feature: CadFeature) => !!scene && !scene.shell.activeCommand && !extra?.id &&
    !scene.tree.activeSketchId && holeWizard.snapshot().stage !== 'cut' &&
    (editableExtrusion(feature) || !!extra?.canEdit(feature));
  return {
    editingId: extra?.id ?? command?.editingId ?? null,
    canEdit,
    history:scene&&!scene.shell.activeCommand&&!scene.tree.activeSketchId&&!command?.editingId?extra?.history:undefined,
    edit(feature: CadFeature) {
      if (!canEdit(feature)) return;
      if (editableExtrusion(feature)) command?.edit(feature);
      else extra?.open(feature);
    },
  };
}
