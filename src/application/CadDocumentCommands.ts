import type { CadCommand, CadCommandResult } from '../contracts/commands';
import type { CadDocument, CadPartDocument } from '../contracts/document';
import type { CadSketchSolverAdapter } from '../contracts/sketchSolver';
import { applySketchGrowthCommand, isSketchGrowthCommand } from './commands/SketchCommandHandlers';
import { drawingChange } from './commands/DrawingChange';
import { applyDocumentEdit, isEdit } from './commands/DocumentEdits';
import { applyFeature } from './commands/PartFeatures';

function requirePart(document: CadDocument): CadPartDocument {
  if (document.kind !== 'part') throw new Error('Command requires a Part document');
  return document;
}

/** Applies one validated non-rebuild command to the live document owned by CadApplicationImpl. */
export function applyDocumentCommandTo(
  document: CadDocument,
  command: Exclude<CadCommand, { id: 'document.rebuild' }>,
  drawingSolver?: CadSketchSolverAdapter,
): CadCommandResult {
  if (isEdit(command)) {
    // Validate before publishing. Failed commands must leave live references held by the editor intact.
    const candidate = structuredClone(document);
    const result = (document.kind === 'drawing' || document.kind === 'fragment')
      && (candidate.kind === 'drawing' || candidate.kind === 'fragment')
      && (command.id === 'draft.batch' || command.id === 'draft.update' || command.id === 'draft.create'
        || command.id === 'draft.delete' || command.id === 'draft.layers')
      ? drawingChange(document, candidate, command, drawingSolver)
      : applyDocumentEdit(candidate, command);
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
  const part = requirePart(document);
  if (isSketchGrowthCommand(command)) return applySketchGrowthCommand(part, command);
  return applyFeature(part, command);
}
