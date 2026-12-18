import { analyzeSketchProfile } from './SketchProfile';
import {
  curveDistance, distance, lineAngleDegrees, polar, toMeasureCurve,
} from './SketchMeasurementGeometry';
import type { CadDocument, CadPoint2, CadSketchEntity } from '../contracts/document';
import type { CadSketchEntityId, CadSketchId } from '../contracts/ids';
import type {
  CadMeasurementRequest,
  CadSketchEntitiesResult,
  CadSketchEntityKind,
  CadSketchEntityMeasurement,
  CadSketchPairMeasurement,
} from '../contracts/measurement';
import type { CadSketchSolverAdapter } from '../contracts/sketchSolver';

const EPS = 1e-9;
const TAU = Math.PI * 2;

/**
 * Pure ASA document-geometry measurements for one Sketch. It reads the passed
 * (persisted or transiently solved) CadDocument only and returns serializable
 * values; no DOM or CAD kernel state is involved.
 */
export function measureSketchEntities(
  document: Readonly<CadDocument>,
  request: Extract<CadMeasurementRequest, { kind: 'sketch-entities' }>,
): CadSketchEntitiesResult {
  if (document.kind !== 'part') throw new Error('Измерение эскиза доступно только для детали');
  const sketch = document.sketches.find((item) => item.id === request.sketchId);
  if (!sketch) throw new Error('Активный эскиз не найден в документе');
  if (request.entityIds.length > 2) throw new Error('Можно выбрать не более двух элементов эскиза');

  const requested: CadSketchEntity[] = [];
  for (const id of request.entityIds) {
    const entity = sketch.entities.find((item) => item.id === id);
    if (!entity) throw new Error('Выбранный элемент эскиза не найден в документе');
    validateSketchEntity(entity);
    requested.push(entity);
  }

  const result: CadSketchEntitiesResult = {
    kind: 'sketch-entities',
    sketchId: sketch.id,
    entities: requested.map(measureEntity),
  };
  if (requested.length === 2) result.pair = measurePair(requested[0], requested[1]);
  const profile = analyzeSketchProfile(sketch);
  if (profile.ok && Number.isFinite(profile.profile.area) && profile.profile.area >= 0) {
    result.profileArea = profile.profile.area;
  }
  return result;
}

/** Solve one Sketch transiently through the shared solver; persisted data is never mutated. */
export async function solveMeasuredSketch(
  document: Readonly<CadDocument>,
  sketchId: CadSketchId,
  solver: CadSketchSolverAdapter,
): Promise<Readonly<CadDocument>> {
  if (document.kind !== 'part') throw new Error('Измерение эскиза доступно только для детали');
  const sketch = document.sketches.find((item) => item.id === sketchId);
  if (!sketch) throw new Error('Активный эскиз не найден в документе');
  const solved = structuredClone(document);
  if (sketch.entities.length === 0) return solved;
  await solver.init();
  const result = solver.solve(document, sketchId);
  if (!result.ok || !result.converged) {
    const reason = result.diagnostics.find(item => item.severity === 'error')?.message
      ?? `Решатель эскиза не сошёлся для ${sketchId}`;
    throw new Error(reason);
  }
  const target = solved.sketches.find(item => item.id === sketchId);
  if (!target) throw new Error('Активный эскиз не найден в документе');
  target.entities = structuredClone(result.entities);
  return solved;
}

export function validateSketchEntity(entity: CadSketchEntity): void {
  if (!entity || typeof entity !== 'object') throw new Error('Некорректный элемент эскиза');
  if (entity.type === 'line') {
    assertPoint(entity.data.from, 'Отрезок: начало');
    assertPoint(entity.data.to, 'Отрезок: конец');
    const length = distance(entity.data.from, entity.data.to);
    if (!(length > EPS) || !Number.isFinite(length)) {
      throw new Error('Отрезок имеет нулевую длину или недопустимые координаты');
    }
    return;
  }
  if (entity.type === 'circle') {
    assertPoint(entity.data.center, 'Окружность: центр');
    const diameter = entity.data.diameter;
    if (!Number.isFinite(diameter) || !(diameter > EPS)) {
      throw new Error('Окружность имеет недопустимый диаметр');
    }
    return;
  }
  if (entity.type === 'arc') {
    assertPoint(entity.data.center, 'Дуга: центр');
    const { radius, startAngle, endAngle } = entity.data;
    if (!Number.isFinite(radius) || !(radius > EPS)) throw new Error('Дуга имеет недопустимый радиус');
    if (!Number.isFinite(startAngle) || !Number.isFinite(endAngle)) {
      throw new Error('Дуга имеет недопустимые углы');
    }
    const sweep = endAngle - startAngle;
    if (!Number.isFinite(sweep) || !(sweep > EPS) || sweep >= TAU - EPS) {
      throw new Error('Дуга должна иметь угол больше 0° и меньше 360°');
    }
    return;
  }
  throw new Error('Неподдерживаемый тип элемента эскиза');
}

function measureEntity(entity: CadSketchEntity): CadSketchEntityMeasurement {
  if (entity.type === 'line') {
    const { from, to } = entity.data;
    const length = distance(from, to);
    return {
      entityId: entity.id,
      entityType: 'line',
      length,
      start: copyPoint(from),
      end: copyPoint(to),
    };
  }
  if (entity.type === 'circle') {
    const radius = entity.data.diameter / 2;
    return {
      entityId: entity.id,
      entityType: 'circle',
      radius,
      diameter: entity.data.diameter,
      circumference: 2 * Math.PI * radius,
      area: Math.PI * radius * radius,
      center: copyPoint(entity.data.center),
    };
  }
  const { center, radius, startAngle, endAngle } = entity.data;
  const sweep = endAngle - startAngle;
  return {
    entityId: entity.id,
    entityType: 'arc',
    radius,
    diameter: 2 * radius,
    arcLength: radius * sweep,
    sweepDegrees: sweep * 180 / Math.PI,
    chord: 2 * radius * Math.sin(sweep / 2),
    center: copyPoint(center),
    start: polar(center, radius, startAngle),
    end: polar(center, radius, endAngle),
  };
}

function measurePair(a: CadSketchEntity, b: CadSketchEntity): CadSketchPairMeasurement {
  const minDistance = curveDistance(toMeasureCurve(a), toMeasureCurve(b));
  if (!Number.isFinite(minDistance)) throw new Error('Не удалось вычислить расстояние между элементами');
  const pair: CadSketchPairMeasurement = {
    entityIds: [a.id, b.id] as [CadSketchEntityId, CadSketchEntityId],
    entityTypes: [entityKind(a), entityKind(b)],
    minDistance: Math.max(0, minDistance),
  };
  if (a.type === 'line' && b.type === 'line') {
    const angle = lineAngleDegrees(a, b);
    if (angle !== undefined) pair.angleDegrees = angle;
  }
  return pair;
}

function entityKind(entity: CadSketchEntity): CadSketchEntityKind {
  return entity.type;
}

function assertPoint(point: CadPoint2, label: string): void {
  if (!Array.isArray(point) || point.length < 2
    || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
    throw new Error(`${label}: координаты должны быть конечными числами`);
  }
}

function copyPoint(point: CadPoint2): CadPoint2 {
  return [point[0], point[1]];
}
