import type { CadRevolveAxis } from '../../contracts/commands';
import type { CadPartDocument, CadSketch } from '../../contracts/document';
import type { CadSketchId } from '../../contracts/ids';
import { analyzeSketchProfile } from '../../application/SketchProfile';
import { featureProfileSketch, type FeatureAvailability } from '../PartFeatureAvailability';
import { resolveSelectedPartSketch } from '../PartSketchSelection';

export type FusionRevolveOperation = 'add' | 'cut';
export type FusionRevolveWorkspace = 'solid' | 'sketch';

export interface FusionRevolveState {
  open: boolean;
  operation: FusionRevolveOperation;
  sketchId: CadSketchId | null;
  axis: CadRevolveAxis;
  angle: number;
  reverse: boolean;
  error: string | null;
  busy: boolean;
}

export const FUSION_REVOLVE_DEFAULT_ANGLE = 360;
export const CLOSED: FusionRevolveState = {
  open: false, operation: 'add', sketchId: null, axis: 'horizontal',
  angle: FUSION_REVOLVE_DEFAULT_ANGLE, reverse: false, error: null, busy: false,
};

export interface RevolveAvailability extends FeatureAvailability {
  sketch?: Readonly<CadSketch>;
}

/** Shared profile admission for the action catalog and the Fusion Revolve panel. */
export function revolveAvailability(
  part: Readonly<CadPartDocument> | null | undefined,
  activeSketch: Readonly<CadSketch> | null | undefined,
  activeSketchId: CadSketchId | null | undefined,
  cut: boolean,
): RevolveAvailability {
  if (!part) {
    return {
      enabled: false,
      reason: cut ? 'Вырезание вращением доступно только для детали' : 'Элемент вращения доступен только для детали',
    };
  }
  if (activeSketchId || activeSketch) return { enabled: false, reason: 'Завершите редактирование эскиза' };
  if (cut && part.bodies.length === 0) return { enabled: false, reason: 'Сначала постройте тело' };
  const sketch = resolveSelectedPartSketch(part) ?? featureProfileSketch(part, activeSketch ?? null);
  if (!sketch) return { enabled: false, reason: 'Создайте и завершите эскиз с замкнутым контуром' };
  const analysis = analyzeSketchProfile(sketch);
  if (!analysis.ok) return { enabled: false, reason: analysis.reason };
  return { enabled: true, sketch };
}

/** Field-level validation for the live panel; runtime failures are kept separately in state.error. */
export function revolveStateError(
  part: Readonly<CadPartDocument> | null | undefined,
  state: FusionRevolveState,
): string | null {
  if (!(Number.isFinite(state.angle) && state.angle > 0 && state.angle <= 360)) {
    return 'Угол вращения должен быть больше 0° и не превышать 360°.';
  }
  if (state.operation === 'cut' && (!part || part.bodies.length === 0)) return 'Сначала постройте тело';
  const sketch = part?.sketches.find((item) => item.id === state.sketchId);
  if (!sketch) return 'Эскиз профиля недоступен';
  const axis = state.axis;
  if (typeof axis === 'object') {
    const entity = sketch.entities.find((item) => item.id === axis.entityId);
    if (!entity || entity.type !== 'line') return 'Ось вращения должна ссылаться на отрезок выбранного эскиза.';
    const dx = entity.data.to[0] - entity.data.from[0];
    const dy = entity.data.to[1] - entity.data.from[1];
    if (!(Math.hypot(dx, dy) > 1e-9)) return 'Ось вращения не может иметь нулевую длину.';
  }
  return null;
}
