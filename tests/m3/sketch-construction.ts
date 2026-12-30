import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CadApplicationImpl, PlaneGCSSketchSolverRuntime, createEmptyCadDocument,
  parseCadDocument, serializeCadDocument,
  type CadPartDocument, type CadRuntimeAdapter, type CadRuntimeRecomputeResult,
  type CadSketchEntityId, type CadSketchId,
} from '../../src';

class NoopRuntime implements CadRuntimeAdapter {
  async recompute(): Promise<CadRuntimeRecomputeResult> { return { ok: true, diagnostics: [], runtimeRevision: 'construction-test' }; }
  async captureReference(): Promise<never> { throw new Error('unused'); }
  dispose(): void {}
}

const app = new CadApplicationImpl(createEmptyCadDocument('part', { title: 'Construction test' }), new NoopRuntime());
const part = () => app.getDocument() as Readonly<CadPartDocument>;
const sketchId = (await app.execute({ id: 'sketch.create', payload: { support: 'XY', name: 'Construction' } })).createdIds?.[0] as CadSketchId;
const lineId = (await app.execute({ id: 'sketch.line', payload: { sketchId, from: [0, 1], to: [5, 3] } })).createdIds?.[0] as CadSketchEntityId;
const circleId = (await app.execute({ id: 'sketch.circle', payload: { sketchId, center: [9, 0], diameter: 4 } })).createdIds?.[0] as CadSketchEntityId;
assert.ok(sketchId && lineId && circleId);

const enabled = await app.execute({ id: 'sketch.construction', payload: { sketchId, entityId: lineId } });
assert.equal(enabled.ok, true, enabled.error?.message);
let line = part().sketches[0].entities.find((entity) => entity.id === lineId);
assert.equal(line?.type, 'line');
if (!line || line.type !== 'line') throw new Error('Expected Line');
assert.equal(line.data.construction, true);
const horizontal = await app.execute({ id: 'constraint.horizontal', payload: { sketchId, entityId: lineId } });
assert.equal(horizontal.ok, true, horizontal.error?.message);
const solver = new PlaneGCSSketchSolverRuntime();
await solver.init();
const solved = solver.solve(app.getDocument(), sketchId);
assert.equal(solved.ok, true, solved.diagnostics.map((item) => item.message).join('; '));
const solvedLine = solved.entities.find((entity) => entity.id === lineId);
assert.ok(solvedLine && solvedLine.type === 'line');
if (!solvedLine || solvedLine.type !== 'line') throw new Error('Expected solved Line');
assert.equal(solvedLine.data.construction, true, 'solver preview must preserve construction metadata');
assert.ok(Math.abs(solvedLine.data.from[1] - solvedLine.data.to[1]) < 1e-5, 'construction Line must remain solver geometry');

const saved = serializeCadDocument(app.getDocument());
const reopened = parseCadDocument(saved) as CadPartDocument;
const reopenedLine = reopened.sketches[0].entities.find((entity) => entity.id === lineId);
assert.ok(reopenedLine && reopenedLine.type === 'line');
if (!reopenedLine || reopenedLine.type !== 'line') throw new Error('Expected reopened Line');
assert.equal(reopenedLine.data.construction, true);

const arcId=(await app.execute({id:'sketch.arc',payload:{sketchId,center:[0,0],start:[1,0],end:[0,1]}})).createdIds![0] as CadSketchEntityId;
for(const entityId of [circleId,arcId]){
  assert.equal((await app.execute({id:'sketch.construction',payload:{sketchId,entityId}})).ok,true);
  const solved=solver.solve(part(),sketchId);
  assert.equal(solved.entities.find(e=>e.id===entityId)?.data.construction,true);
}
const beforeInvalid=serializeCadDocument(part());
assert.equal((await app.execute({id:'sketch.construction',payload:{sketchId,entityId:'missing' as CadSketchEntityId}})).ok,false);
assert.equal(serializeCadDocument(part()),beforeInvalid,'a missing entity must roll back');
const otherSketchId = (await app.execute({ id: 'sketch.create', payload: { support: 'XY', name: 'Other' } })).createdIds?.[0] as CadSketchId;
const otherLineId = (await app.execute({ id: 'sketch.line', payload: { sketchId: otherSketchId, from: [0, 0], to: [2, 0] } })).createdIds?.[0] as CadSketchEntityId;
const beforeCross = serializeCadDocument(app.getDocument());
const cross = await app.execute({ id: 'sketch.construction', payload: { sketchId, entityId: otherLineId } });
assert.equal(cross.ok, false);
assert.equal(serializeCadDocument(app.getDocument()), beforeCross, 'cross-Sketch toggle must roll back');

const historyApp = new CadApplicationImpl(createEmptyCadDocument('part'), new NoopRuntime());
const historySketch = (await historyApp.execute({ id: 'sketch.create', payload: { support: 'XY', name: 'History' } })).createdIds?.[0] as CadSketchId;
const historyLine = (await historyApp.execute({ id: 'sketch.line', payload: { sketchId: historySketch, from: [0, 0], to: [4, 0] } })).createdIds?.[0] as CadSketchEntityId;
assert.equal((await historyApp.execute({ id: 'sketch.construction', payload: { sketchId: historySketch, entityId: historyLine } })).ok, true);
assert.equal(((historyApp.getDocument() as CadPartDocument).sketches[0].entities[0] as any).data.construction, true);
assert.equal((await historyApp.undo()).ok, true);
assert.equal(((historyApp.getDocument() as CadPartDocument).sketches[0].entities[0] as any).data.construction, undefined);
assert.equal((await historyApp.redo()).ok, true);
assert.equal(((historyApp.getDocument() as CadPartDocument).sketches[0].entities[0] as any).data.construction, true);

const runtimeSource = readFileSync('src/runtime/OpenCascadePartRuntime.ts', 'utf8');
const profileSource = readFileSync('src/application/SketchProfile.ts', 'utf8');
const overlaySource = readFileSync('src/web/viewport/SketchOverlayLayer.tsx', 'utf8');
const solidSource = readFileSync('src/runtime/OpenCascadeProfileSolid.ts', 'utf8');
const prismSource = readFileSync('src/runtime/RuntimePrisms.ts', 'utf8');
assert.match(runtimeSource, /return runtimePrism\(this\.oc,part,feature,currentShape,this\.featureShapes,this\.objects\.adaptive\)/);
assert.match(prismSource, /solvedSketchProfile\(sketch\)/, 'Part runtime must use the validated sketch profile for solids');
assert.match(solidSource, /buildPrismProfiles\(sketch\)/, 'Part runtime must delegate profile validation to the shared profile owner');
assert.match(profileSource, /if \(entity\.data\.construction\) continue;\s*if \(entity\.type === 'line'/, 'Exclude construction geometry before branching on type');
assert.doesNotMatch(runtimeSource + prismSource + solidSource, /rectangle-edge-/, 'Part runtime must not derive profile shape from Rectangle tool metadata');
assert.match(overlaySource, /data-sketch-construction/);
assert.match(overlaySource, /construction/);

historyApp.dispose(); solver.dispose(); app.dispose();
console.log('ASA-CAD Construction PASS (Line, arc and circle toggle + solver + profile exclusion + persistence/history)');
