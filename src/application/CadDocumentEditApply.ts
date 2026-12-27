import type { CadCommand, CadCommandResult } from '../contracts/commands';
import type { CadDocument } from '../contracts/document';
import type { CadSketchSolverAdapter } from '../contracts/sketchSolver';
import { drawingChange } from './commands/DrawingChange';
import { recordModelViews } from './commands/DrawingTrack';
import { applyDocumentEdit, isEdit } from './commands/DocumentEdits';

/** Applies one validated document-edit command to the live document owned by CadApplicationImpl. */
export function applyDocumentEditCommandTo(
  document: CadDocument,
  command: Exclude<CadCommand, { id: 'document.rebuild' }>,
  drawingSolver?: CadSketchSolverAdapter,
): CadCommandResult {
  if (!isEdit(command)) throw new Error('Command is not a document edit');
  // Validate before publishing. Failed commands must leave live references held by the editor intact.
  const candidate = structuredClone(document);
  const result = (document.kind === 'drawing' || document.kind === 'fragment')
    && (candidate.kind === 'drawing' || candidate.kind === 'fragment')
    && (command.id === 'draft.batch' || command.id === 'draft.update' || command.id === 'draft.create'
      || command.id === 'draft.delete' || command.id === 'draft.layers')
    ? drawingChange(document, candidate, command, drawingSolver)
    : applyDocumentEdit(candidate, command);
  if(document.kind==='drawing'&&candidate.kind==='drawing'&&command.id==='drawing.sheet'
    &&command.payload.op==='modelViews'&&result.ok)recordModelViews(document,candidate,command.payload.sheetId);
  // A fragment owns the optional feature data at its root. Rewinding
  // before the first feature removes keys that Object.assign would retain.
  if (document.kind === 'fragment' && candidate.kind === 'fragment') {
    for (const key of ['equations', 'patterns', 'repeats', 'features'] as const) {
      if (!(key in candidate)) delete document[key];
    }
  }
  Object.assign(document, candidate);
  return result;
}
