import assert from 'node:assert/strict';
import { near, waitSolvedOverlay } from './M3BrowserHarness.mjs';

export async function waitSolvedRectangle(page, size) {
  const overlay = await waitSolvedOverlay(page, 4, 'direct Rectangle');
  assert.equal(await page.getByTestId('sketch-dof').textContent(), 'DoF: 4', 'rectangle retains only position and size');
  assert.equal(await overlay.locator('line[data-sketch-entity-id]').count(), 4, 'Rectangle overlay must contain four persisted/solved edges');
  const bounds = await overlay.locator('line[data-sketch-entity-id]').evaluateAll((nodes) =>
    ['x', 'y'].map((axis) => {
      const points = nodes.flatMap((node) => [1, 2].map((end) => Number(node.getAttribute(axis + end))));
      return [Math.min(...points), Math.max(...points)];
    }));
  if (size) size.forEach((value, axis) => near(bounds[axis][1] - bounds[axis][0], value, 0.9, 'solved Rectangle span'));
  return {
    x: bounds[0], y: bounds[1], entityCount: Number(await overlay.getAttribute('data-entity-count')),
    identity: {
      sketchId: await overlay.getAttribute('data-sketch-id'),
      support: await page.locator('[data-testid="part-model-stage"]').getAttribute('data-sketch-support'),
      entityIds: await overlay.locator('line[data-sketch-entity-id]').evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-sketch-entity-id')).sort()),
    },
  };
}

export function rectangleIntent(document) {
  return Object.fromEntries([
    'documentId', 'kind', 'schemaVersion', 'engineVersion', 'units',
    'sketches', 'constraints', 'dimensions', 'features', 'stableReferences',
  ].map((key) => [key, document[key]]));
}

export function assertSavedRectangle(document) {
  const sketch = document.sketches[0];
  const edges = sketch?.entities.filter((item) => item.type === 'line' && /^rectangle-edge-/.test(item.data.role ?? '')) ?? [];
  assert.equal(edges.length, 4, 'saved direct Rectangle must contain four rectangle edges');
  assert.equal(document.dimensions.length, 0, 'direct Rectangle must not silently add driving dimensions');
  assert.deepEqual(sketch.constraintIds, document.constraints.map(c => c.id));
  assert.equal(document.constraints.length, 8);
  for (const [i, edge] of edges.entries()) {
    const direction = i % 2 === 0 ? 'horizontal' : 'vertical';
    assert.ok(document.constraints.some(c => c.type === direction && c.entityIds[0] === edge.id));
    const corner = document.constraints.find(c => c.type === 'coincident' && c.data.refs[0].entityId === edge.id);
    assert.deepEqual(corner?.data.refs, [
      { entityId: edge.id, point: 'b' },
      { entityId: edges[(i + 1) % 4].id, point: 'a' },
    ], 'the next edge must share this corner, including the last-to-first join');
  }

  const xs = edges.flatMap((edge) => [edge.data.from[0], edge.data.to[0]]);
  const ys = edges.flatMap((edge) => [edge.data.from[1], edge.data.to[1]]);
  near(Math.min(...xs), -30, 0.9, 'saved Rectangle min x');
  near(Math.max(...xs), 30, 0.9, 'saved Rectangle max x');
  near(Math.min(...ys), -20, 0.9, 'saved Rectangle min y');
  near(Math.max(...ys), 20, 0.9, 'saved Rectangle max y');
}
