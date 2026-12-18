import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl,
  OpenCascadePartRuntime,
  PlaneGCSSketchSolverRuntime,
  SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument,
  parseCadDocument,
  serializeCadDocument,
  type CadCommand,
  type CadPartDocument,
  type CadSketchEntityId,
  type CadSketchId,
} from '../../src';

const oc = await initOpenCascade();
const near = (actual: number, expected: number, label: string, eps = 1e-3) =>
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= eps, `${label}: ${actual} != ${expected}`);
const PI = Math.PI;

function createApp(document = createEmptyCadDocument('part', { title: 'revolve' })) {
  const core = new OpenCascadePartRuntime(oc);
  const app = new CadApplicationImpl(
    document,
    new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime()),
  );
  return { core, app };
}

async function run(app: CadApplicationImpl, command: CadCommand) {
  const result = await app.execute(command);
  assert.equal(result.ok, true, `${command.id}: ${result.error?.message}`);
  return result;
}

async function reject(app: CadApplicationImpl, command: CadCommand, pattern: RegExp) {
  const result = await app.execute(command);
  assert.equal(result.ok, false, `${command.id} must be rejected`);
  assert.match(result.error?.message ?? '', pattern);
  return result;
}

async function rebuild(core: OpenCascadePartRuntime, app: CadApplicationImpl) {
  const result = await app.execute({ id: 'document.rebuild', payload: {} });
  assert.equal(result.ok, true, `rebuild: ${result.error?.message}`);
  const analysis = core.getLastAnalysis();
  assert.ok(analysis, 'rebuild must publish B-Rep analysis');
  return analysis;
}

async function rectangleSketch(app: CadApplicationImpl, origin: [number, number], width: number, height: number) {
  const [sketchId] = (await run(app, { id: 'sketch.create', payload: { support: 'XY' } })).createdIds as CadSketchId[];
  await run(app, { id: 'sketch.rectangle', payload: { sketchId, origin, width, height } });
  await run(app, { id: 'sketch.finish', payload: { sketchId } });
  return sketchId;
}

function partOf(app: CadApplicationImpl): CadPartDocument {
  const document = app.getDocument();
  assert.equal(document.kind, 'part');
  return document as CadPartDocument;
}

function assertBounds(bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }, expected: number[], label: string) {
  const actual = [bounds.minX, bounds.minY, bounds.minZ, bounds.maxX, bounds.maxY, bounds.maxZ];
  actual.forEach((value, index) => near(value, expected[index], `${label}.bounds[${index}]`, 1e-4));
}

// Full 360° horizontal revolve of an off-axis rectangle: solid ring, persistence, undo/redo, reopen.
{
  const { core, app } = createApp();
  try {
    const sketchId = await rectangleSketch(app, [0, 5], 10, 5);
    const feature = await run(app, { id: 'feature.revolve', payload: { sketchId, angle: 360, axis: 'horizontal' } });
    assert.equal(feature.createdIds?.length, 2, 'additive revolve creates feature and first body');
    const part = partOf(app);
    assert.equal(part.features.length, 1);
    assert.equal(part.features[0].type, 'revolve');
    assert.equal(part.features[0].name, 'Элемент вращения 1');
    assert.deepEqual(part.features[0].parameters, { sketchId, angle: 360, axis: 'horizontal' });
    assert.equal(part.bodies.length, 1);
    assert.equal(part.bodies[0].name, 'Тело 1');
    assert.equal(part.stableReferences.length, 0);

    const analysis = await rebuild(core, app);
    near(analysis.volume, 750 * PI, 'ring volume');
    assert.equal(analysis.featureCount, 1);
    assertBounds(analysis.bounds, [0, -10, -10, 10, 10, 10], 'ring');

    const raw = serializeCadDocument(app.getDocument());
    assert.ok(!/TopoDS|window\.oc/.test(raw), 'serialization must never leak kernel data');
    assert.equal(JSON.parse(raw).features[0].parameters.axis, 'horizontal');
    assert.match(raw, new RegExp(sketchId));

    const undo = await app.undo();
    assert.equal(undo.ok, true);
    assert.equal(partOf(app).features.length, 0);
    assert.equal(partOf(app).bodies.length, 0);
    assert.equal(partOf(app).sketches.length, 1);
    const redo = await app.redo();
    assert.equal(redo.ok, true);
    assert.equal(serializeCadDocument(app.getDocument()), raw);
    near(core.getLastAnalysis()!.volume, 750 * PI, 'redo ring volume');

    const reopened = createApp(parseCadDocument(raw));
    try {
      const reopenedAnalysis = await rebuild(reopened.core, reopened.app);
      near(reopenedAnalysis.volume, 750 * PI, 'reopened ring volume');
      assertBounds(reopenedAnalysis.bounds, [0, -10, -10, 10, 10, 10], 'reopened ring');
      assert.equal(reopenedAnalysis.featureCount, 1);
    } finally {
      reopened.app.dispose();
    }
  } finally {
    app.dispose();
  }
}

// Vertical axis and partial reverse revolve change sweep direction and bounds.
{
  const vertical = createApp();
  try {
    const sketchId = await rectangleSketch(vertical.app, [5, 0], 5, 10);
    await run(vertical.app, { id: 'feature.revolve', payload: { sketchId, angle: 360, axis: 'vertical' } });
    const analysis = await rebuild(vertical.core, vertical.app);
    near(analysis.volume, 750 * PI, 'vertical ring volume');
    assertBounds(analysis.bounds, [-10, 0, -10, 10, 10, 10], 'vertical ring');
  } finally {
    vertical.app.dispose();
  }
  for (const reverse of [false, true]) {
    const partial = createApp();
    try {
      const sketchId = await rectangleSketch(partial.app, [0, 5], 10, 5);
      const payload = { sketchId, angle: 180, axis: 'horizontal' as const, ...(reverse ? { reverse: true } : {}) };
      await run(partial.app, { id: 'feature.revolve', payload });
      const feature = partOf(partial.app).features[0];
      assert.equal(feature.parameters.angle, 180);
      assert.equal(feature.parameters.reverse, reverse ? true : undefined);
      const analysis = await rebuild(partial.core, partial.app);
      near(analysis.volume, 375 * PI, `partial ${reverse ? 'reverse' : 'forward'} volume`);
      assertBounds(analysis.bounds, [0, -10, reverse ? -10 : 0, 10, 10, reverse ? 0 : 10], `partial ${reverse}`);
    } finally {
      partial.app.dispose();
    }
  }
}

// Explicit sketch line axis stores a stable entity id instead of a subshape ordinal.
{
  const { core, app } = createApp();
  try {
    const sketchId = await rectangleSketch(app, [0, 0], 10, 5);
    const edge = partOf(app).sketches[0].entities.find(
      (entity) => entity.type === 'line' && entity.data.from[1] === 0 && entity.data.to[1] === 0,
    );
    assert.ok(edge, 'rectangle bottom edge must be available as axis');
    const axis = { entityId: edge.id as CadSketchEntityId };
    await run(app, { id: 'feature.revolve', payload: { sketchId, angle: 360, axis } });
    assert.deepEqual(partOf(app).features[0].parameters.axis, axis);
    const raw = serializeCadDocument(app.getDocument());
    const reopened = createApp(parseCadDocument(raw));
    try {
      const analysis = await rebuild(reopened.core, reopened.app);
      near(analysis.volume, 250 * PI, 'line-axis cylinder volume');
      assertBounds(analysis.bounds, [0, -5, -5, 10, 5, 5], 'line-axis cylinder');
      assert.deepEqual(JSON.parse(raw).features[0].parameters.axis, { entityId: edge.id });
    } finally {
      reopened.app.dispose();
    }
    await rebuild(core, app);
    near(core.getLastAnalysis()!.volume, 250 * PI, 'line-axis live volume');
  } finally {
    app.dispose();
  }
}

// Additive revolve unions into the existing body and fills the ring bore.
{
  const { core, app } = createApp();
  try {
    const ringSketch = await rectangleSketch(app, [0, 5], 10, 5);
    await run(app, { id: 'feature.revolve', payload: { sketchId: ringSketch, angle: 360, axis: 'horizontal' } });
    await rebuild(core, app);
    const plugSketch = await rectangleSketch(app, [0, 0], 10, 7);
    const plug = await run(app, { id: 'feature.revolve', payload: { sketchId: plugSketch, angle: 360, axis: 'horizontal' } });
    assert.equal(plug.createdIds?.length, 1, 'subsequent additive revolve creates no body');
    const part = partOf(app);
    assert.equal(part.bodies.length, 1);
    assert.deepEqual(part.features.map((feature) => [feature.type, feature.name]), [
      ['revolve', 'Элемент вращения 1'],
      ['revolve', 'Элемент вращения 2'],
    ]);
    const analysis = await rebuild(core, app);
    near(analysis.volume, 1000 * PI, 'union volume', 1e-2);
    assertBounds(analysis.bounds, [0, -10, -10, 10, 10, 10], 'union');
  } finally {
    app.dispose();
  }
}

// Cut revolve removes a revolved internal torus and validates target material.
{
  const { core, app } = createApp();
  try {
    const ringSketch = await rectangleSketch(app, [0, 5], 10, 5);
    await run(app, { id: 'feature.revolve', payload: { sketchId: ringSketch, angle: 360, axis: 'horizontal' } });
    near((await rebuild(core, app)).volume, 750 * PI, 'ring before cut');
    const [cutSketch] = (await run(app, { id: 'sketch.create', payload: { support: 'XY' } })).createdIds as CadSketchId[];
    await run(app, { id: 'sketch.circle', payload: { sketchId: cutSketch, center: [5, 8], diameter: 2 } });
    await run(app, { id: 'sketch.finish', payload: { sketchId: cutSketch } });
    const cut = await run(app, { id: 'feature.cutRevolve', payload: { sketchId: cutSketch, angle: 360, axis: 'horizontal' } });
    assert.equal(cut.createdIds?.length, 1);
    const part = partOf(app);
    assert.equal(part.bodies.length, 1);
    assert.equal(part.features.at(-1)?.type, 'cut-revolve');
    assert.equal(part.features.at(-1)?.name, 'Вырезать вращением 1');
    const analysis = await rebuild(core, app);
    near(analysis.volume, 750 * PI - 16 * PI * PI, 'cut torus volume', 1e-2);
    assertBounds(analysis.bounds, [0, -10, -10, 10, 10, 10], 'cut ring');
    assert.equal(analysis.featureCount, 2);
    const raw = serializeCadDocument(app.getDocument());
    assert.ok(!/TopoDS|window\.oc/.test(raw));
    const reopened = createApp(parseCadDocument(raw));
    try {
      const reopenedAnalysis = await rebuild(reopened.core, reopened.app);
      near(reopenedAnalysis.volume, 750 * PI - 16 * PI * PI, 'reopened cut volume', 1e-2);
    } finally {
      reopened.app.dispose();
    }
  } finally {
    app.dispose();
  }
  const noBody = createApp();
  try {
    const sketchId = await rectangleSketch(noBody.app, [0, 5], 10, 5);
    await run(noBody.app, { id: 'feature.cutRevolve', payload: { sketchId, angle: 360, axis: 'horizontal' } });
    await reject(noBody.app, { id: 'document.rebuild', payload: {} }, /cut has no target body/);
  } finally {
    noBody.app.dispose();
  }
  const noHit = createApp();
  try {
    const ringSketch = await rectangleSketch(noHit.app, [0, 5], 10, 5);
    await run(noHit.app, { id: 'feature.revolve', payload: { sketchId: ringSketch, angle: 360, axis: 'horizontal' } });
    await rebuild(noHit.core, noHit.app);
    const [cutSketch] = (await run(noHit.app, { id: 'sketch.create', payload: { support: 'XY' } })).createdIds as CadSketchId[];
    await run(noHit.app, { id: 'sketch.circle', payload: { sketchId: cutSketch, center: [5, 20], diameter: 2 } });
    await run(noHit.app, { id: 'sketch.finish', payload: { sketchId: cutSketch } });
    await run(noHit.app, { id: 'feature.cutRevolve', payload: { sketchId: cutSketch, angle: 360, axis: 'horizontal' } });
    await reject(noHit.app, { id: 'document.rebuild', payload: {} }, /не пересекает материал детали/);
  } finally {
    noHit.app.dispose();
  }
}

// Serialized validation rejects malformed axes/angles, and an axis through the contour fails at rebuild.
{
  const { core, app } = createApp();
  try {
    const sketchId = await rectangleSketch(app, [0, 5], 10, 5);
    await reject(app, { id: 'feature.revolve', payload: { sketchId: 'missing' as CadSketchId, angle: 360, axis: 'horizontal' } }, /Unknown sketch/);
    for (const angle of [0, -15, 360.5, Number.NaN]) {
      await reject(app, { id: 'feature.revolve', payload: { sketchId, angle, axis: 'horizontal' } }, /Угол вращения/);
    }
    await reject(app, { id: 'feature.revolve', payload: { sketchId, angle: 360, axis: 'diagonal' as never } }, /Укажите ось вращения/);
    await reject(app, {
      id: 'feature.revolve', payload: { sketchId, angle: 360, axis: { entityId: 'missing' as CadSketchEntityId } },
    }, /должна ссылаться на отрезок/);
    const [circleSketch] = (await run(app, { id: 'sketch.create', payload: { support: 'XY' } })).createdIds as CadSketchId[];
    const circle = await run(app, { id: 'sketch.circle', payload: { sketchId: circleSketch, center: [5, 0], diameter: 4 } });
    await reject(app, {
      id: 'feature.revolve', payload: { sketchId: circleSketch, angle: 360, axis: { entityId: circle.createdIds![0] as CadSketchEntityId } },
    }, /должна ссылаться на отрезок/);
  } finally {
    app.dispose();
  }
  const straddle = createApp();
  try {
    const sketchId = await rectangleSketch(straddle.app, [-5, -5], 10, 10);
    await run(straddle.app, { id: 'feature.revolve', payload: { sketchId, angle: 360, axis: 'horizontal' } });
    const rebuildResult = await reject(straddle.app, { id: 'document.rebuild', payload: {} }, /ось вращения пересекает профиль/);
    assert.equal(rebuildResult.changed, false);
    assert.ok(core);
  } finally {
    straddle.app.dispose();
  }
}

console.log('Fusion Revolve Node OpenCascade oracle PASS');
