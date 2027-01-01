import type { CadCommandId } from './commands';

/**
 * Runtime command IDs currently implemented by CadApplicationImpl. The
 * `satisfies` clause keeps this list type-checked against the public union.
 */
export const CAD_IMPLEMENTED_COMMAND_IDS = [
  'document.rebuild',
  'draft.batch',
  'draft.layers',
  'draft.create',
  'draft.update',
  'draft.delete',
  'drawing.sheet',
  'text.edit',
  'spec.rows',
  'assembly.component',
  'sketch.create',
  'sketch.line',
  'sketch.rectangle',
  'sketch.circle',
  'sketch.shape',
  'sketch.change',
  'sketch.offset',
  'sketch.trim',
  'sketch.extend',
  'sketch.fillet',
  'sketch.construction',
  'sketch.finish',
  'constraint.coincident',
  'constraint.horizontal',
  'constraint.vertical',
  'constraint.fixed',
  'dimension.linear',
  'dimension.diameter',
  'feature.objects',
  'feature.editParameter',
  'feature.construction',
  'feature.material',
  'feature.remove',
  'feature.history',
  'feature.configure',
  'part.color',
  'feature.primitive',
  'feature.box',
  'feature.extrude',
  'feature.cutExtrude',
  'feature.revolve',
  'feature.cutRevolve',
  'feature.fillet',
  'feature.fullFillet',
  'feature.chamfer',
  'feature.facePrism',
  'feature.editFaces',
  'feature.draft',
  'feature.shell',
  'feature.offsetFace',
  'part.dimension.setValue',
] as const satisfies readonly CadCommandId[];

const implemented = new Set<string>(CAD_IMPLEMENTED_COMMAND_IDS);

/**
 * Product/UI IDs do not need to equal lower-level CadApplication command IDs.
 * The mapping is centralized here so React components never invent aliases.
 */
export const CAD_BACKEND_COMMAND_ALIASES = {
  'system.rebuild': 'document.rebuild',
  'part.sketch.create': 'sketch.create',
  'part.box': 'feature.box',
  'part.extrude': 'feature.extrude',
  'part.cutExtrude': 'feature.cutExtrude',
  'part.revolve': 'feature.revolve',
  'part.cutRevolve': 'feature.cutRevolve',
  'part.fillet': 'feature.fillet',
  'part.fullFillet': 'feature.fullFillet',
  'part.chamfer': 'feature.chamfer',
  'part.draft': 'feature.draft',
  'part.shell': 'feature.shell',
  'part.offsetFace': 'feature.offsetFace',
} as const satisfies Record<string, CadCommandId>;

export function resolveCadBackendCommandId(value: string): CadCommandId | null {
  if (implemented.has(value)) return value as CadCommandId;
  return CAD_BACKEND_COMMAND_ALIASES[value as keyof typeof CAD_BACKEND_COMMAND_ALIASES] ?? null;
}
