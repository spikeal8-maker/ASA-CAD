import type { CadEditorMode } from './editorModes';
import type { CadDocument } from '../contracts/document';
import { cadEditorPath } from './routes';

export type LabEntry = CadEditorMode | 'choose';
export type LabReturn = '/home' | '/projects';

/** ASA Lab creates a cad project once. The link never creates a second project. */
export function asaLabCadLaunchPath(projectId: string, editor: LabEntry = 'choose', returnTo: LabReturn = '/home') {
  return cadEditorPath(projectId) + '?' + new URLSearchParams({editor, returnTo});
}

export function labEntry(search: string): LabEntry {
  const id = new URLSearchParams(search).get('editor');
  return id === 'kompas' || id === 'fusion' || id === 'vassalite' ? id : 'choose';
}

/** An old "choose" link and a plain project URL both resume the saved editor. */
export function labDocumentMode(search: string, document: Pick<CadDocument, 'kind' | 'metadata'>): CadEditorMode {
  const explicit = labEntry(search);
  const requested = explicit === 'choose' ? document.metadata?.cadEditor : explicit;
  if (requested === 'fusion' && (document.kind === 'part' || document.kind === 'drawing')) return requested;
  if (requested === 'kompas') return requested;
  return document.kind === 'part' ? 'vassalite' : 'kompas';
}

const uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const classroomReturn = new RegExp(`^/classrooms/${uuid}(?:/projects|[?]seat=${uuid})?$`);

/** Accept a single, exact Lab route. Never navigate to an arbitrary URL from the query. */
export function labReturnPath(search: string) {
  const targets = new URLSearchParams(search).getAll('returnTo');
  const target = targets.length === 1 ? targets[0] : undefined;
  if (target && (target === '/projects' || target === '/classrooms?tab=projects' || classroomReturn.test(target))) return '/#' + target;
  return '/#/home';
}
