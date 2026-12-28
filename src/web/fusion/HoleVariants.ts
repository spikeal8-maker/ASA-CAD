import { analyzeSketchProfile } from '../../application/SketchProfile';
import type { CadSketch } from '../../contracts/document';
import { validateHoleModifier, type CadHoleModifier } from '../../contracts/holeModifier';

export type HoleVariantKind = 'simple' | 'counterbore' | 'countersink';

export interface HoleVariantSnapshot {
  kind: HoleVariantKind;
  counterboreDiameter: number;
  counterboreDepth: number;
  countersinkDiameter: number;
  countersinkAngle: number;
}

export interface HoleSnapshotEntity {
  id: string;
  type: string;
  diameter?: number;
  construction?: boolean;
}

export interface HoleEditorSnapshot {
  documentId:string|null;
  activeWorkspace:string;
  activeCommand:string|null;
  activeSketchId:string|null;
  supportError:string;
  sketches:readonly {id:string;entities:readonly HoleSnapshotEntity[]}[];
  features:readonly {id:string;type:string;sketchId?:string}[];
}

export const HOLE_VARIANT_DEFAULTS: HoleVariantSnapshot = {
  kind: 'simple',
  counterboreDiameter: 18,
  counterboreDepth: 3,
  countersinkDiameter: 18,
  countersinkAngle: 90,
};

export function variantForKind(kind: HoleVariantKind): HoleVariantSnapshot {
  return { ...HOLE_VARIANT_DEFAULTS, kind };
}

export function holeVariantModifier(variant: HoleVariantSnapshot): CadHoleModifier | undefined {
  if (variant.kind === 'simple') return undefined;
  if (variant.kind === 'counterbore') {
    return { kind: 'counterbore', diameter: variant.counterboreDiameter, depth: variant.counterboreDepth };
  }
  return { kind: 'countersink', diameter: variant.countersinkDiameter, angle: variant.countersinkAngle };
}

export function circleDiameterFromEntities(entities: readonly HoleSnapshotEntity[]): number | null {
  const visible = entities.filter((entity) => !(entity.type === 'line' && entity.construction));
  if (visible.length !== 1 || visible[0].type !== 'circle') return null;
  const diameter = visible[0].diameter;
  return typeof diameter === 'number' && Number.isFinite(diameter) && diameter > 0 ? diameter : null;
}

export function holeVariantError(
  variant: HoleVariantSnapshot,
  holeDiameter: number | null,
  options: { requireCircle?: boolean; blindDistance?: number } = {},
): string | null {
  if (variant.kind === 'simple') return null;
  if (options.requireCircle && holeDiameter === null) {
    return 'Отверстие с цековкой или зенковкой поддерживается только для одного круглого контура.';
  }
  const hole = holeVariantModifier(variant);
  if (!hole) return null;
  try {
    validateHoleModifier(hole, holeDiameter ?? undefined, options.blindDistance);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function singleCircleDiameter(sketch: Readonly<CadSketch> | null): number | null {
  if (!sketch) return null;
  const analysis = analyzeSketchProfile(sketch);
  if (!analysis.ok || !analysis.profile.outer.circle || analysis.profile.holes.length > 0) return null;
  return analysis.profile.outer.circle.radius * 2;
}

export function holeStageError(
  variant: HoleVariantSnapshot,
  holeDiameter: number | null,
  stage: 'idle' | 'support' | 'circle' | 'finish' | 'cut' | 'complete',
  blindDistance?: number,
): string | null {
  const requireCircle = stage === 'finish' || stage === 'cut';
  return holeVariantError(variant, holeDiameter, { requireCircle, blindDistance });
}

export function holeCompleteMessage(kind: HoleVariantKind): string {
  return kind === 'counterbore'
    ? 'Отверстие с цековкой создано настоящим CAD-ядром'
    : kind === 'countersink'
    ? 'Отверстие с зенковкой создано настоящим CAD-ядром'
    : 'Отверстие создано настоящим CAD-ядром';
}

export function idleHoleState(eligibility: { eligible: boolean; disabledReason: string }, message: string) {
  return {
    ...eligibility,
    stage: 'idle' as const,
    holeSketchId: null,
    holeFeatureId: null,
    holeDiameter: null,
    holeError: null,
    variant: HOLE_VARIANT_DEFAULTS,
    sawCutCommand: false,
    message,
  };
}
