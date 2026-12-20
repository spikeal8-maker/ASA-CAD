import type { CadEditorMode } from './editorModes';
import { cadEditorPath } from './routes';

export type LabEntry = CadEditorMode | 'choose';
export type LabReturn = '/home' | '/projects';

/** ASA Lab creates a cad project once. The link never creates a second project. */
export function asaLabCadLaunchPath(projectId: string, editor: LabEntry = 'choose', returnTo: LabReturn = '/home') {
  return cadEditorPath(projectId) + '?' + new URLSearchParams({editor, returnTo});
}

export function labEntry(search: string): LabEntry {
  const id = new URLSearchParams(search).get('editor');
  return id === 'choose' || id === 'fusion' || id === 'vassalite' ? id : 'kompas';
}

export function labReturnPath(search: string) {
  return new URLSearchParams(search).get('returnTo') === '/projects' ? '/#/projects' : '/#/home';
}
