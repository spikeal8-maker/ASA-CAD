import type { PerspectiveCamera, Raycaster, Vector2 } from 'three';
import type { ViewportMeshRecord } from './ViewportMeshLayer';
import type { ViewportBasePlaneCandidate, ViewportBodyCandidate, ViewportEdgeCandidate,
  ViewportFaceCandidate, ViewportSelectionMode } from './ViewportPicking';

type Surface = ViewportFaceCandidate | ViewportEdgeCandidate;
type Target = Surface | ViewportBasePlaneCandidate | ViewportBodyCandidate;

export function pointerHits(
  event: PointerEvent, canvas: HTMLCanvasElement, camera: PerspectiveCamera, pointer: Vector2,
  raycaster: Raycaster, records: readonly ViewportMeshRecord[], mode: ViewportSelectionMode,
  planeHits: () => ViewportBasePlaneCandidate[], preselect: boolean,
) {
  const rect = canvas.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
  raycaster.setFromCamera(pointer, camera);
  const meshes = records.map(r => r.mesh);
  const front = raycaster.intersectObjects(meshes, false);
  const targets: Target[] = [];
  let surface: Surface | undefined;
  for (const hit of front) {
    const source = records.find(r => r.mesh === hit.object)!.source;
    const { meshId, bodyId, sourceFeatureId } = source;
    const point = hit.point.toArray();
    const base = { meshId, bodyId, sourceFeatureId, distance: hit.distance, point };
    if (mode === 'none' && bodyId) targets.push({ ...base, kind: 'body', bodyId });
    if (hit.faceIndex == null || mode === 'edge' || (!preselect && mode !== 'face')) continue;
    const i = hit.faceIndex * 3;
    const group = source.faceGroups.find(f => i >= f.start && i < f.start + f.count);
    if (!group) continue;
    // A boundary point can lie on two faces. Keep the capture point just
    // inside the triangle that actually produced the screen hit.
    for (let axis = 0; axis < 3; axis++) {
      const v = (j: number) => source.positions[3 * source.indices[i+j] + axis];
      const center = (v(0) + v(1) + v(2)) / 3;
      point[axis] += (center - point[axis]) * 0.0001;
    }
    const face: ViewportFaceCandidate = { ...base, kind: 'face', faceIndex: group.faceIndex };
    surface ??= face;
    if (mode === 'face') targets.push(face);
  }
  if (mode !== 'edge') targets.push(...planeHits());
  if (preselect || mode === 'edge') {
    // Convert the CSS pixel hit zone to model units at the surface, including
    // zoom and touch input. Test occlusion on the actual line, not the pointer.
    const distance = front[0]?.distance ?? (records[0]?.mesh.geometry.boundingSphere?.center.distanceTo(camera.position) ?? 0);
    const pixel = 2 * (camera.isPerspectiveCamera ? distance : 1) / (rect.height * camera.projectionMatrix.elements[5]);
    const radius = event.pointerType === 'touch' ? 13 : 6;
    raycaster.params.Line.threshold = pixel * radius;
    const lines = raycaster.intersectObjects(records.map(r => r.edges), false);
    const touchedFace = preselect && event.pointerType === 'touch' && surface?.kind === 'face' ? surface : undefined;
    let edgePosition: Vector2 | undefined;
    let best = Infinity;
    for (const hit of lines) {
      const record = records.find(r => r.edges === hit.object)!;
      const source = record.source;
      const projected = hit.point.clone().project(camera);
      const px = Math.hypot((projected.x - pointer.x) * rect.width, (projected.y - pointer.y) * rect.height) / 2;
      if (px > radius || px >= best) continue;
      raycaster.setFromCamera(pointer.clone().set(projected.x, projected.y), camera);
      const cover = raycaster.intersectObjects(meshes, false)[0];
      const behind = cover && cover.distance + distance * 1e-5 < raycaster.ray.origin.distanceTo(hit.point);
      // Explicit edge tools can reach a back edge with a precise click. A
      // visible edge in range always wins; normal face selection never pierces.
      if (behind && (mode !== 'edge' || px > radius / 2)) continue;
      const score = behind ? radius + px : px;
      if (score >= best) continue;
      best = score;
      if (touchedFace) edgePosition = pointer.clone().set(projected.x, projected.y);
      // At an exact vertex several kernel edges have zero distance. Anchor
      // inside the winning segment, preserving the original click elsewhere.
      const point = hit.point.clone();
      if (hit.index != null) {
        const pos = record.edges.geometry.getAttribute('position');
        const a = point.clone().fromBufferAttribute(pos,hit.index);
        const b = point.clone().fromBufferAttribute(pos,hit.index+1);
        const limit = a.distanceToSquared(b) * 0.0001;
        if (point.distanceToSquared(a) < limit) point.lerpVectors(a,b,0.01);
        else if (point.distanceToSquared(b) < limit) point.lerpVectors(a,b,0.99);
      }
      surface = { kind: 'edge', meshId: source.meshId, sourceFeatureId: source.sourceFeatureId,
        bodyId: source.bodyId, segmentIndex: hit.index, distance: hit.distance, point: point.toArray() };
    }
    // A finger can cover both edges of a thin face. Keep the face in its
    // central band when a short step away from the nearest edge crosses its
    // opposite boundary. Exact edge taps and explicit edge tools take priority.
    if (touchedFace && edgePosition && best > 2 && surface?.meshId === touchedFace.meshId) {
      const across = pointer.clone().lerp(edgePosition, -1.75);
      raycaster.setFromCamera(across, camera);
      const probe = raycaster.intersectObjects(meshes, false)[0];
      const index = probe?.faceIndex == null ? -1 : probe.faceIndex * 3;
      const sameFace = probe && probe.object === front[0].object &&
        records.find(r => r.mesh === probe.object)?.source.faceGroups.some(group =>
          group.faceIndex === touchedFace.faceIndex && index >= group.start && index < group.start + group.count);
      if (!sameFace) surface = touchedFace;
    }
    if (surface?.kind === 'edge') {
      if (mode === 'edge') targets.push(surface);
      else if (surface.bodyId) {
        const { bodyId, ...other } = surface;
        targets.splice(0, targets.length, { ...other, kind: 'body', bodyId });
      }
    }
  }
  return { targets, surface };
}
