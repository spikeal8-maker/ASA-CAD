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

// Independent B-Rep oracle for Fusion hole variants: volumes, bounds, cylindrical
// walls and conical entry faces reconstructed from the saved ASA document.
const file = process.argv[2];
if (!file) throw new Error('Usage: fusion-hole-measure.ts <saved-document.json>');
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
  const cones = [];
  for (let index = 0; internals.finalShape; index += 1) {
    const face = captureFace(internals.oc, internals.finalShape, index);
    if (!face) break;
    if (face.surf === 'cylinder') {
      cylinders.push({ centroid: face.centroid, radius: face.radius ?? null, area: face.area });
    }
  }
  if (internals.finalShape) {
    const explorer = new internals.oc.TopExp_Explorer_2(
      internals.finalShape,
      internals.oc.TopAbs_ShapeEnum.TopAbs_FACE,
      internals.oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
    );
    try {
      while (explorer.More()) {
        const face = internals.oc.TopoDS.Face_1(explorer.Current());
        const surface = internals.oc.BRep_Tool.Surface_2(face);
        if (!surface.IsNull()) {
          const adaptor = new internals.oc.GeomAdaptor_Surface_2(surface);
          if (adaptor.GetType() === internals.oc.GeomAbs_SurfaceType.GeomAbs_Cone) {
            const props = new internals.oc.GProp_GProps_1();
            internals.oc.BRepGProp.SurfaceProperties_1(face, props, false, true);
            const center = props.CentreOfMass();
            cones.push({
              centroid: [center.X(), center.Y(), center.Z()],
              area: props.Mass(),
              semiAngle: adaptor.Cone().SemiAngle(),
            });
            props.delete();
          }
        }
        explorer.Next();
      }
    } finally {
      explorer.delete();
    }
  }
  console.log(JSON.stringify({
    ok: true,
    volume: analysis.volume,
    bounds: analysis.bounds,
    featureCount: analysis.featureCount,
    stableReferenceCount: document.kind === 'part' ? document.stableReferences.length : 0,
    cylinders,
    cones,
  }));
} finally {
  app.dispose();
}
