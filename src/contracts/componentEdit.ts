import type { CadDocumentReference, CadPartDocument } from './document';
import type { CadOccurrenceId } from './ids';

export interface ComponentPlacement { name: string; source: CadDocumentReference; translation: readonly [number, number, number]; part?: CadPartDocument }
export type ComponentEdit = import('./assemblyJoints').JointEdit
  | { op:'add'; placement:ComponentPlacement }
  | { op:'pinLocal'; id:CadOccurrenceId; projectId:string; revision:number; part:CadPartDocument }
  | { op:'remove'|'resetRotation'; id:CadOccurrenceId }
  | { op:'move'|'duplicate'; id:CadOccurrenceId; translation:ComponentPlacement['translation'] }
  | { op:'rotate'; id:CadOccurrenceId; axis:'X'|'Y'|'Z'; degrees:number }
  | { op:'visibility'; id:CadOccurrenceId; visible:boolean }
  | { op:'refresh'; ids:CadOccurrenceId[]; projectId:string; from:number; revision:number; part:CadPartDocument };
