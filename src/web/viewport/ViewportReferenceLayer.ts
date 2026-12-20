import {
  REFERENCE_HOVER_COLOR,
  REFERENCE_SELECTION_COLOR,
  type ViewportReferencePlane,
  type ViewportReferenceScene,
} from './PartReferenceGeometry';
import type { ViewportBasePlaneCandidate } from './ViewportPicking';
import type { ViewportSelectionSnapshot } from './ViewportSelectionController';
import { gatePlaneHover, subscribePlaneHover } from './planeHoverGate';
import { guideVisible, planesSelectable, subscribeReferences } from './referenceVisibility';

type Three = typeof import('three');

const FILL_OPACITY = { idle: 0, hover: 0.1, selected: 0.16 } as const;

/**
 * Three adapter for the Part origin: axis lines and translucent base planes.
 * Plane identity crosses the picking seam as the document plane name only.
 */
export function createViewportReferenceLayer(THREE: Three, reference: ViewportReferenceScene, redraw?: () => void) {
  const group = new THREE.Group();
  group.name = 'asa-part-origin';

  const planes = reference.planes.map((plane: ViewportReferencePlane) => {
    const [a, b, c, d] = plane.corners.map((corner) => new THREE.Vector3(...corner));
    const outlineMaterial = new THREE.LineBasicMaterial({ color: plane.color, depthWrite: false });
    const outline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([a, b, c, d]), outlineMaterial);
    const fillMaterial = new THREE.MeshBasicMaterial({
      color: plane.color,
      transparent: true,
      opacity: FILL_OPACITY.idle,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fill = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d]), fillMaterial);
    // Passive origin guides belong behind the part. Hit testing still uses
    // the original finite planes and actual 3D positions.
    outline.renderOrder = -1;
    fill.renderOrder = 1;
    fill.userData = { cadPlaneId: plane.id };
    outline.userData = { cadPlaneId: plane.id };
    group.add(fill, outline);
    return { plane, outline, outlineMaterial, fill, fillMaterial };
  });

  const axes = reference.axes.map((axis) => {
    const material = new THREE.LineBasicMaterial({ color: axis.color, depthWrite: false });
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(...axis.end)]),
      material,
    );
    line.renderOrder = -1;
    line.userData = { cadAxis: axis.id };
    group.add(line);
    return { line, material };
  });

  // Fusion builds its own reference display from these meshes. Only the
  // KOMPAS adapter supplies a redraw callback and consumes these preferences.
  const syncVisibility = () => {
    for (const { plane, outline, fill } of planes) {
      outline.visible = fill.visible = guideVisible(plane.id);
    }
    for (const { line } of axes) line.visible = guideVisible('axes');
  };
  if (redraw) syncVisibility();
  const unsubscribeVisibility = redraw && subscribeReferences(syncVisibility, redraw);

  // Raycaster also intersects invisible objects. Exclude them before ranking.
  const hits = (raycaster: InstanceType<Three['Raycaster']>): ViewportBasePlaneCandidate[] =>
    redraw && !planesSelectable() ? [] : raycaster.intersectObjects(
      planes.filter(record => record.fill.visible).map(record => record.fill), false,
    ).flatMap((hit) => {
      const record = planes.find((item) => item.fill === hit.object);
      return record
        ? [{
          kind: 'base-plane' as const,
          planeId: record.plane.id,
          distance: hit.distance,
          point: [hit.point.x, hit.point.y, hit.point.z] as const,
        }]
        : [];
    });

  const applySnapshot = (snapshot: Readonly<ViewportSelectionSnapshot>) => {
    const gated = gatePlaneHover(snapshot);
    const hovered = gated.hoverCandidate?.kind === 'base-plane' ? gated.hoverCandidate.planeId : null;
    const commandPlane = gated.selectedCommandCandidate?.kind === 'base-plane'
      ? gated.selectedCommandCandidate.planeId
      : null;
    const selected = commandPlane ?? gated.selectedPlaneId;
    for (const record of planes) {
      const state = record.plane.id === selected ? 'selected' : record.plane.id === hovered ? 'hover' : 'idle';
      const color = state === 'selected' ? REFERENCE_SELECTION_COLOR : state === 'hover' ? REFERENCE_HOVER_COLOR : record.plane.color;
      if (!record.outlineMaterial.transparent) record.outline.renderOrder = state === 'idle' ? -1 : 2;
      record.outlineMaterial.color.setHex(color);
      record.fillMaterial.color.setHex(color);
      record.fillMaterial.opacity = FILL_OPACITY[state];
    }
  };
  let lastSnapshot: Readonly<ViewportSelectionSnapshot> | null = null;
  const refresh = (snapshot: Readonly<ViewportSelectionSnapshot>) => {
    lastSnapshot = snapshot;
    applySnapshot(snapshot);
  };
  // A command ending must clear a hovered plane immediately, not on the next move.
  const unsubscribeGate = subscribePlaneHover(() => { if (lastSnapshot) applySnapshot(lastSnapshot); });

  const dispose = () => {
    unsubscribeGate();
    unsubscribeVisibility?.();
    for (const record of planes) {
      record.outline.geometry.dispose();
      record.outlineMaterial.dispose();
      record.fill.geometry.dispose();
      record.fillMaterial.dispose();
    }
    for (const axis of axes) {
      axis.line.geometry.dispose();
      axis.material.dispose();
    }
  };

  return { group, hits, refresh, dispose };
}

export type ViewportReferenceLayer = ReturnType<typeof createViewportReferenceLayer>;
