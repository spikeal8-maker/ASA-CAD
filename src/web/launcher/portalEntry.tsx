import type { CadEditorMode } from '../../browser/editorModes';

let active: Promise<CadEditorMode|null> | undefined;
// Standalone host entry. Additional clicks must not start duplicate creation flows.
export default function chooseEditor():Promise<CadEditorMode|null> {
  if(active)return Promise.resolve(null);
  active=import('./portalPicker').then(module=>module.pick()).finally(()=>{active=undefined;});
  return active;
}
