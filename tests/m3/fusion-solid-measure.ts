import { readFileSync } from 'node:fs';
import initOpenCascade from '../../vendor/toubkal/node_modules/opencascade.js/dist/node.js';
import {
  CadApplicationImpl,
  OpenCascadePartRuntime,
  PlaneGCSSketchSolverRuntime,
  SolvedSketchPartRuntimeAdapter,
  parseCadDocument,
} from '../../src';
import { captureFace } from '../../vendor/toubkal/src/services/StableRef';

// Independent geometry oracle: rebuilds the saved ASA Part intent with the
// Node OpenCascade runtime and prints exact B-Rep bounds/volume as JSON.
const file = process.argv[2];
if (!file) throw new Error('Usage: fusion-solid-measure.ts <saved-document.json>');
const document = parseCadDocument(readFileSync(file, 'utf8'));
const oc = await initOpenCascade();
const core = new OpenCascadePartRuntime(oc);
const app = new CadApplicationImpl(
  document,
  new SolvedSketchPartRuntimeAdapter(core, new PlaneGCSSketchSolverRuntime()),
);
try {
  const rebuild = await app.execute({ id: 'document.rebuild', payload: {} });
  if (!rebuild.ok) throw new Error(rebuild.error?.message ?? 'OpenCascade rebuild failed');
  const analysis = core.getLastAnalysis();
  if (!analysis) throw new Error('OpenCascade produced no B-Rep');
  const internals = core as unknown as { oc: any; finalShape: any };
  const cylinders = [];
  for (let index = 0; internals.finalShape; index++) {
    const face = captureFace(internals.oc, internals.finalShape, index);
    if (!face) break;
    if (face.surf === 'cylinder') {
      cylinders.push({ centroid: face.centroid, axis: face.axis ?? null, radius: face.radius ?? null, area: face.area });
    }
  }
  console.log(JSON.stringify({
    ok: true,
    volume: analysis.volume,
    bounds: analysis.bounds,
    featureCount: analysis.featureCount,
    stableReferenceCount: document.kind === 'part' ? document.stableReferences.length : 0,
    cylinders,
  }));
} finally {
  app.dispose();
}
