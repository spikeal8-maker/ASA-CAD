import type { CadEditorMode } from '../../browser/editorModes';

import type { LabChoice } from './EditorChooser';
type Selection = CadEditorMode | LabChoice | null;
let active: Promise<Selection> | undefined;
// Standalone host entry. Additional clicks must not start duplicate creation flows.
export default function chooseEditor(options?:{withKind:boolean}):Promise<Selection> {
  if(active)return Promise.resolve(null);
  active=import('./portalPicker').then(module=>module.pick(options?.withKind)).finally(()=>{active=undefined;});
  return active;
}
