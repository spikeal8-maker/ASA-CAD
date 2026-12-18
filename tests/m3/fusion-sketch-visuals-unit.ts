import assert from 'node:assert/strict';
import type { CadConstraint, CadSketchEntity } from '../../src/contracts/document';
import { sketchGridStep, sketchGridTicks } from '../../src/web/fusion/sketchPresentation';
import { sketchConstraintBadges, sketchLocalPerPixel } from '../../src/web/fusion/sketchVisualGeometry';

// Grid scale is shared with snapping/geometry; the presentation split must keep the original step selection.
const step = sketchGridStep(210.0981851498398, 889);
assert.equal(step, 5, 'default Fusion grid minor step stays 5 units');
assert.deepEqual(
  sketchGridTicks(-105, 105, step).filter(tick => tick.major).map(tick => tick.value),
  [-100, -75, -50, -25, 0, 25, 50, 75, 100],
  'major grid ticks stay every 25 units',
);

// Camera-derived local units per CSS pixel; degenerate/absent cameras fall back to the frame scale.
assert.equal(sketchLocalPerPixel(null, 0.25), 0.25);
assert.equal(sketchLocalPerPixel({ a: 4, b: 0, c: 0, d: 4, e: 10, f: 20 }, 0.25), 0.25);
assert.equal(sketchLocalPerPixel({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }, 0.25), 0.5);
assert.ok(Math.abs(sketchLocalPerPixel({ a: 0, b: 3, c: -3, d: 0, e: 0, f: 0 }, 0.25) - 1 / 3) < 1e-12);
assert.equal(sketchLocalPerPixel({ a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 }, 0.25), 0.25);

const entity = {
  id: 'line-1', type: 'line', data: { from: [-10, 0], to: [10, 0], construction: false },
} as unknown as CadSketchEntity;
const constraint = (id: string, type: string, entityIds: string[]) =>
  ({ id, type, entityIds }) as unknown as CadConstraint;
const entities = [entity];
const displayedIds = new Set(['line-1']);
const badges = sketchConstraintBadges([
  constraint('c1', 'horizontal', ['line-1']),
  constraint('c2', 'coincident', ['line-1']),
  constraint('c3', 'equal', ['line-1']),
  constraint('c4', 'vertical', ['hidden']),
], entities, displayedIds, 0.25);
assert.deepEqual(badges.map(item => [item.constraint.id, item.x, item.y]), [
  ['c1', 2.25, -2.25],
  ['c2', 6.5, -2.25],
  ['c3', 2.25, -6.5],
], 'badges stagger around one entity anchor and skip hidden entities');
console.log('ASA-CAD Fusion sketch visuals unit PASS');
