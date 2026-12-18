import assert from 'node:assert/strict';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import { captureFace } from '../../vendor/toubkal/src/services/StableRef';
import {
  CadApplicationImpl,
  OpenCascadePartRuntime,
  PlaneGCSSketchSolverRuntime,
  SolvedSketchPartRuntimeAdapter,
  createEmptyCadDocument,
  parseCadDocument,
  serializeCadDocument,
  type CadFeatureId,
  type CadSketchId,
} from '../../src';

const oc = await initOpenCascade();
const PI = Math.PI;
const B = { minX: -30, minY: -20, minZ: 0, maxX: 30, maxY: 20, maxZ: 10 };
const near = (a: number, b: number, label: string, tolerance = 1e-4) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} != ${b}`);

function createApp(document = createEmptyCadDocument('part', { title: 'hole-variants' })) {
  const core = new OpenCascadePartRuntime(oc);
  const app = new CadApplicationImpl(
    document,
    new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime()),
  );
  return { core, app };
}

async function run(app: CadApplicationImpl, command: Parameters<CadApplicationImpl['execute']>[0]) {
  const result = await app.execute(command);
  assert.equal(result.ok, true, `${command.id}: ${result.error?.message}`);
  return result.createdIds ?? [];
}

async function rebuild(core: OpenCascadePartRuntime, app: CadApplicationImpl) {
  const result = await app.execute({ id: 'document.rebuild', payload: {} });
  assert.equal(result.ok, true, `rebuild failed: ${result.error?.message}`);
  const analysis = core.getLastAnalysis();
  assert.ok(analysis);
  return analysis;
}

function cylinders(core: OpenCascadePartRuntime) {
  const { oc: kernel, finalShape } = core as unknown as { oc: any; finalShape: any };
  const found: Array<{ radius: number; centroid: number[]; area: number }> = [];
  for (let index = 0; finalShape; index += 1) {
    const face = captureFace(kernel, finalShape, index);
    if (!face) break;
    if (face.surf === 'cylinder') {
      found.push({ radius: face.radius!, centroid: face.centroid, area: face.area });
    }
  }
  return found;
}

function coneFaces(core: OpenCascadePartRuntime) {
  const { oc: kernel, finalShape } = core as unknown as { oc: any; finalShape: any };
  const found: Array<{ semiAngle: number; centroid: number[]; area: number }> = [];
  if (!finalShape) return found;
  const explorer = new kernel.TopExp_Explorer_2(
    finalShape, kernel.TopAbs_ShapeEnum.TopAbs_FACE, kernel.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  try {
    while (explorer.More()) {
      const face = kernel.TopoDS.Face_1(explorer.Current());
      const surface = kernel.BRep_Tool.Surface_2(face);
      if (!surface.IsNull()) {
        const adaptor = new kernel.GeomAdaptor_Surface_2(surface);
        if (adaptor.GetType() === kernel.GeomAbs_SurfaceType.GeomAbs_Cone) {
          const cone = adaptor.Cone();
          const props = new kernel.GProp_GProps_1();
          kernel.BRepGProp.SurfaceProperties_1(face, props, false, true);
          const center = props.CentreOfMass();
          found.push({
            semiAngle: cone.SemiAngle(),
            centroid: [center.X(), center.Y(), center.Z()],
            area: props.Mass(),
          });
          props.delete();
        }
      }
      explorer.Next();
    }
  } finally {
    explorer.delete();
  }
  return found;
}

function assertBounds(bounds: typeof B, label: string) {
  for (const key of ['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ'] as const) {
    near(bounds[key], B[key], `${label}.${key}`);
  }
}

function hasCylinder(list: Array<{ radius: number; centroid: number[]; area: number }>,
  radius: number, z: number, area: number, label: string) {
  const match = list.find((item) => Math.abs(item.radius - radius) < 1e-4
    && Math.abs(item.centroid[2] - z) < 1e-3
    && Math.abs(item.centroid[0]) < 1e-3 && Math.abs(item.centroid[1]) < 1e-3);
  assert.ok(match, `${label}: missing cylinder r=${radius} z=${z} in ${JSON.stringify(list)}`);
  near(match.area, area, `${label}.area`, 1e-2);
}

async function plate(app: CadApplicationImpl, reverse = false) {
  const [sketch] = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId[];
  await run(app, { id: 'sketch.rectangle', payload: { sketchId: sketch, origin: [-30, -20], width: 60, height: 40 } });
  const [extrudeId] = await run(app, {
    id: 'feature.extrude', payload: { sketchId: sketch, distance: 10, reverse },
  }) as CadFeatureId[];
  return { sketch, extrudeId };
}

async function topHoleSketch(app: CadApplicationImpl, extrudeId: CadFeatureId, diameter = 12) {
  const support = await app.captureReference({
    kind: 'face', sourceFeatureId: extrudeId, point: [0, 0, 10], semanticRole: 'sketch-support-face',
  });
  const [sketchId] = await run(app, { id: 'sketch.create', payload: { support } }) as CadSketchId[];
  await run(app, { id: 'sketch.circle', payload: { sketchId, center: [0, 0], diameter } });
  return sketchId;
}

async function supportCounterbore() {
  const { core, app } = createApp();
  try {
    const { extrudeId } = await plate(app);
    const sketch = await topHoleSketch(app, extrudeId);
    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'support',
        hole: { kind: 'counterbore', diameter: 18, depth: 3 },
      },
    });
    const analysis = await rebuild(core, app);
    near(analysis.volume, 24000 - 495 * PI, 'counterbore top volume', 1e-3);
    assertBounds(analysis.bounds as typeof B, 'counterbore top bounds');
    const walls = cylinders(core);
    assert.equal(walls.length, 2, 'counterbore should have two coaxial cylinder walls');
    hasCylinder(walls, 6, 3.5, 2 * PI * 6 * 7, 'counterbore main wall');
    hasCylinder(walls, 9, 8.5, 2 * PI * 9 * 3, 'counterbore entry wall at selected top face');
    const feature = app.getDocument().kind === 'part'
      ? app.getDocument().features.at(-1) : null;
    assert.deepEqual(feature?.parameters.hole, { kind: 'counterbore', diameter: 18, depth: 3 });
    assert.equal(feature?.parameters.anchor, 'support');
    const saved = serializeCadDocument(app.getDocument());
    const reopened = createApp(parseCadDocument(saved));
    try {
      const again = await rebuild(reopened.core, reopened.app);
      near(again.volume, 24000 - 495 * PI, 'counterbore reopened volume', 1e-3);
      hasCylinder(cylinders(reopened.core), 9, 8.5, 2 * PI * 9 * 3, 'counterbore reopened entry wall');
    } finally {
      reopened.app.dispose();
    }
  } finally {
    app.dispose();
  }
}

async function supportCountersink() {
  const { core, app } = createApp();
  try {
    const { extrudeId } = await plate(app);
    const sketch = await topHoleSketch(app, extrudeId);
    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'support',
        hole: { kind: 'countersink', diameter: 18, angle: 90 },
      },
    });
    const analysis = await rebuild(core, app);
    const coneDepth = (9 - 6) / Math.tan(Math.PI / 4);
    const frustum = PI * coneDepth / 3 * (9 * 9 + 9 * 6 + 6 * 6);
    const extra = frustum - PI * 36 * coneDepth;
    near(extra, 63 * PI, 'analytic countersink extra volume');
    near(analysis.volume, 24000 - (360 + 63) * PI, 'countersink top volume', 1e-3);
    assertBounds(analysis.bounds as typeof B, 'countersink top bounds');
    const walls = cylinders(core);
    assert.equal(walls.length, 1, 'countersink through hole has one cylindrical wall');
    hasCylinder(walls, 6, 3.5, 2 * PI * 6 * 7, 'countersink main wall');
    const cones = coneFaces(core);
    assert.equal(cones.length, 1, 'countersink should create one conical face');
    near(Math.abs(cones[0].semiAngle), PI / 4, 'countersink half angle', 1e-4);
    const slant = Math.hypot(coneDepth, 9 - 6);
    near(cones[0].area, PI * (9 + 6) * slant, 'countersink cone area', 1e-2);
    assert.ok(cones[0].centroid[2] > 7, `countersink cone must open at top face, got z=${cones[0].centroid[2]}`);
    assert.deepEqual(
      app.getDocument().kind === 'part' ? app.getDocument().features.at(-1)?.parameters.hole : null,
      { kind: 'countersink', diameter: 18, angle: 90 },
    );
  } finally {
    app.dispose();
  }
}

async function bottomFaceCounterbore() {
  const { core, app } = createApp();
  try {
    const { extrudeId } = await plate(app);
    const support = await app.captureReference({
      kind: 'face', sourceFeatureId: extrudeId, point: [0, 0, 0], semanticRole: 'sketch-support-face',
    });
    const [sketch] = await run(app, { id: 'sketch.create', payload: { support } }) as CadSketchId[];
    await run(app, { id: 'sketch.circle', payload: { sketchId: sketch, center: [0, 0], diameter: 12 } });
    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'support',
        hole: { kind: 'counterbore', diameter: 18, depth: 3 },
      },
    });
    const analysis = await rebuild(core, app);
    near(analysis.volume, 24000 - 495 * PI, 'bottom-face counterbore volume', 1e-3);
    const walls = cylinders(core);
    hasCylinder(walls, 9, 1.5, 2 * PI * 9 * 3, 'counterbore entry wall at selected bottom face');
    hasCylinder(walls, 6, 6.5, 2 * PI * 6 * 7, 'bottom-face counterbore main wall');
  } finally {
    app.dispose();
  }
}

async function countersinkAngle120() {
  const { core, app } = createApp();
  try {
    const { extrudeId } = await plate(app);
    const sketch = await topHoleSketch(app, extrudeId);
    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'support',
        hole: { kind: 'countersink', diameter: 18, angle: 120 },
      },
    });
    const coneDepth = (9 - 6) / Math.tan((120 * PI) / 360);
    const extra = PI * coneDepth / 3 * (9 - 6) * (9 + 12);
    const analysis = await rebuild(core, app);
    near(analysis.volume, 24000 - (360 + extra / PI) * PI, 'countersink 120 volume', 1e-3);
    const cones = coneFaces(core);
    assert.equal(cones.length, 1);
    near(Math.abs(cones[0].semiAngle), PI / 3, 'countersink 120 half angle', 1e-4);
    hasCylinder(cylinders(core), 6, (10 - coneDepth) / 2, 2 * PI * 6 * (10 - coneDepth), 'countersink 120 main wall');
  } finally {
    app.dispose();
  }
}

async function blindVariants() {
  for (const [label, hole, expected] of [
    ['blind counterbore', { kind: 'counterbore', diameter: 18, depth: 3 }, 24000 - (216 + 135) * PI],
    ['blind countersink', { kind: 'countersink', diameter: 18, angle: 90 }, 24000 - (216 + 63) * PI],
  ] as const) {
    const { core, app } = createApp();
    try {
      const { extrudeId } = await plate(app);
      const sketch = await topHoleSketch(app, extrudeId);
      await run(app, {
        id: 'feature.cutExtrude',
        payload: { sketchId: sketch, end: 'blind', distance: 6, anchor: 'support', hole },
      });
      const analysis = await rebuild(core, app);
      near(analysis.volume, expected, `${label} volume`, 1e-3);
      hasCylinder(cylinders(core), 6, 5.5, 2 * PI * 6 * 3, `${label} main wall`);
    } finally {
      app.dispose();
    }
  }
}

async function originProfileCounterbore(reverse: boolean) {
  const { core, app } = createApp();
  try {
    await plate(app, reverse);
    const [sketch] = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId[];
    await run(app, { id: 'sketch.circle', payload: { sketchId: sketch, center: [0, 0], diameter: 12 } });
    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'profile',
        hole: { kind: 'counterbore', diameter: 18, depth: 3 },
      },
    });
    const analysis = await rebuild(core, app);
    near(analysis.volume, 24000 - 495 * PI, `profile counterbore reverse=${reverse} volume`, 1e-3);
    const walls = cylinders(core);
    if (!reverse) {
      hasCylinder(walls, 9, 1.5, 2 * PI * 9 * 3, 'profile forward entry wall at sketch plane');
      hasCylinder(walls, 6, 6.5, 2 * PI * 6 * 7, 'profile forward main wall');
    } else {
      hasCylinder(walls, 9, -1.5, 2 * PI * 9 * 3, 'profile reverse entry wall at sketch plane');
      hasCylinder(walls, 6, -6.5, 2 * PI * 6 * 7, 'profile reverse main wall');
    }
  } finally {
    app.dispose();
  }
}

async function invalidCases() {
  const { core, app } = createApp();
  try {
    const { extrudeId, sketch: plateSketch } = await plate(app);
    const sketch = await topHoleSketch(app, extrudeId);
    const reject = async (payload: Record<string, unknown>, pattern: RegExp) => {
      const result = await app.execute({
        id: 'feature.cutExtrude', payload: { sketchId: sketch, ...payload },
      } as Parameters<CadApplicationImpl['execute']>[0]);
      assert.equal(result.ok, false, `expected rejection ${String(pattern)}`);
      assert.match(result.error?.message ?? '', pattern);
    };
    await reject({ end: 'through-all', hole: { kind: 'counterbore', diameter: 18, depth: 3 } }, /фасонного отверстия/);
    await reject({ end: 'through-all', anchor: 'support', entrySide: 'min', hole: { kind: 'counterbore', diameter: 18, depth: 3 } }, /фасонного отверстия/);
    await reject({ end: 'blind', distance: 4, anchor: 'support', bottom: 'cone', coneAngle: 90, hole: { kind: 'counterbore', diameter: 18, depth: 3 } }, /фасонного отверстия/);
    await reject({ end: 'through-all', anchor: 'support', hole: { kind: 'counterbore', diameter: 12, depth: 3 } }, /больше диаметра отверстия/);
    await reject({ end: 'through-all', anchor: 'support', hole: { kind: 'counterbore', diameter: 18, depth: 0 } }, /больше 0/);
    await reject({ end: 'through-all', anchor: 'support', hole: { kind: 'countersink', diameter: 12, angle: 90 } }, /больше диаметра отверстия/);
    await reject({ end: 'through-all', anchor: 'support', hole: { kind: 'countersink', diameter: 18, angle: 20 } }, /от 30°/);
    await reject({ end: 'through-all', anchor: 'support', hole: { kind: 'countersink', diameter: 18, angle: 175 } }, /от 30°/);
    await reject({ end: 'blind', distance: 4, anchor: 'support', hole: { kind: 'counterbore', diameter: 18, depth: 4 } }, /меньше глубины отверстия/);
    await reject({ end: 'blind', distance: 2, anchor: 'support', hole: { kind: 'countersink', diameter: 18, angle: 90 } }, /не помещается/);

    const [rect] = await run(app, { id: 'sketch.create', payload: { support: 'XY' } }) as CadSketchId[];
    await run(app, { id: 'sketch.rectangle', payload: { sketchId: rect, origin: [-5, -5], width: 10, height: 10 } });
    const square = await app.execute({
      id: 'feature.cutExtrude',
      payload: { sketchId: rect, end: 'through-all', anchor: 'profile', hole: { kind: 'counterbore', diameter: 18, depth: 3 } },
    });
    assert.equal(square.ok, false);
    assert.match(square.error?.message ?? '', /одного круглого контура/);
    assert.ok(plateSketch);

    const savedBefore = serializeCadDocument(app.getDocument());
    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'support',
        hole: { kind: 'counterbore', diameter: 18, depth: 12 },
      },
    });
    const tooDeep = await app.execute({ id: 'document.rebuild', payload: {} });
    assert.equal(tooDeep.ok, false);
    assert.match(tooDeep.error?.message ?? '', /цековки достигает обратной стороны/);
    const rolled = await app.discardLastChange?.();
    assert.equal(rolled?.ok, true);
    assert.equal(serializeCadDocument(app.getDocument()), savedBefore);

    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'support',
        hole: { kind: 'counterbore', diameter: 70, depth: 3 },
      },
    });
    const tooWide = await app.execute({ id: 'document.rebuild', payload: {} });
    assert.equal(tooWide.ok, false);
    assert.match(tooWide.error?.message ?? '', /границу детали/);
    assert.equal((await app.discardLastChange?.())?.ok, true);

    await run(app, {
      id: 'feature.cutExtrude',
      payload: {
        sketchId: sketch, end: 'through-all', anchor: 'support',
        hole: { kind: 'countersink', diameter: 30, angle: 60 },
      },
    });
    const tooTall = await app.execute({ id: 'document.rebuild', payload: {} });
    assert.equal(tooTall.ok, false);
    assert.match(tooTall.error?.message ?? '', /зенковка достигает обратной стороны|Зенковка достигает обратной стороны/i);
    assert.equal((await app.discardLastChange?.())?.ok, true);
    assert.equal(serializeCadDocument(app.getDocument()), savedBefore);

    await rebuild(core, app);
  } finally {
    app.dispose();
  }
}

await supportCounterbore();
await supportCountersink();
await bottomFaceCounterbore();
await countersinkAngle120();
await blindVariants();
await originProfileCounterbore(false);
await originProfileCounterbore(true);
await invalidCases();
console.log('Fusion hole variants runtime/OCC validation PASS');
