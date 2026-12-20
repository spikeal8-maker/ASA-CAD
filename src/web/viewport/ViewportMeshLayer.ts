import { boundarySegments } from './ViewportBoundaries';
import { edgeAccents } from './ViewportEdgeAccent';
import type { CadViewportPick, CadRenderModel } from '../../contracts/render';
import { FUSION_VISUAL_TOKENS, VIEWPORT_VISUAL_TOKENS } from '../viewportTokens';
import { modelDisplay, subscribeReferences } from './referenceVisibility';
import { wireContour } from './ViewportWireContour';
import type { ViewportSelectionSnapshot } from './ViewportSelectionController';

type Three = typeof import('three');
type RenderMesh = CadRenderModel['meshes'][number];

export interface ViewportMeshRecord {
  mesh: InstanceType<Three['Mesh']>;
  source: RenderMesh;
  materials: Array<InstanceType<Three['MeshStandardMaterial']>>;
  edges: InstanceType<Three['LineSegments']>;
  boundary?: ReturnType<typeof boundarySegments>;
  edgeMaterial: InstanceType<Three['LineBasicMaterial']>;
}

/**
 * Three adapter for tessellated B-Rep bodies: builds face/edge objects from the
 * kernel-neutral render model and maps selection snapshots to face materials.
 */
export function createViewportMeshLayer(THREE: Three, meshes: readonly RenderMesh[],
  mode: import('../../browser/editorModes').CadEditorMode = 'kompas') {
  const group = new THREE.Group();
  const records: ViewportMeshRecord[] = [];
  const fusion = mode === 'fusion';

  for (const source of meshes) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(source.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(source.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(source.indices, 1));
    if(mode==='vassalite')geometry.addGroup(0,source.indices.length,0);
    else for (const face of source.faceGroups) geometry.addGroup(face.start, face.count, 0);
    geometry.computeBoundingSphere();

    // polygonOffset pushes solid surfaces slightly behind the coplanar edge
    // overlay so LineSegments never z-fight with the faces they outline.
    const materials = [
      new THREE.MeshStandardMaterial({
        color: source.color ?? (mode === 'vassalite' ? 0xe91d2d : fusion ? FUSION_VISUAL_TOKENS.solid : VIEWPORT_VISUAL_TOKENS.solid),
        roughness: fusion ? FUSION_VISUAL_TOKENS.roughness : 0.5,
        metalness: fusion ? FUSION_VISUAL_TOKENS.metalness : 0.05,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      new THREE.MeshStandardMaterial({
        color: fusion ? FUSION_VISUAL_TOKENS.facePreselection : VIEWPORT_VISUAL_TOKENS.facePreselection,
        roughness: fusion ? FUSION_VISUAL_TOKENS.hoverRoughness : 0.48,
        metalness: fusion ? FUSION_VISUAL_TOKENS.metalness : 0.05,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      new THREE.MeshStandardMaterial({
        color: fusion ? FUSION_VISUAL_TOKENS.faceSelection : VIEWPORT_VISUAL_TOKENS.faceSelection,
        roughness: fusion ? FUSION_VISUAL_TOKENS.selectionRoughness : 0.42,
        metalness: fusion ? FUSION_VISUAL_TOKENS.metalness : 0.05,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    ];
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.userData = {
      cadMeshId: source.meshId,
      bodyId: source.bodyId,
      sourceFeatureId: source.sourceFeatureId,
      faceGroups: source.faceGroups,
    };
    group.add(mesh);

    const boundary = mode !== 'vassalite' && source.faceGroups.length ? boundarySegments(source) : undefined;
    const edgeGeometry = boundary
      ? new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(boundary.positions,3))
      : new THREE.EdgesGeometry(geometry, 25);
    const edgeMaterial = new THREE.LineBasicMaterial({
      color: mode === 'vassalite' ? 0xb73026 : fusion ? FUSION_VISUAL_TOKENS.edge : VIEWPORT_VISUAL_TOKENS.edge,
      transparent: true,
      opacity: fusion ? FUSION_VISUAL_TOKENS.edgeOpacity : 0.85,
    });
    const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
    edges.userData = {
      cadMeshId: source.meshId,
      bodyId: source.bodyId,
      sourceFeatureId: source.sourceFeatureId,
    };
    group.add(edges);
    records.push({ mesh, source, materials, edges, edgeMaterial, boundary });
  }

  // Wire mode uses the same face geometry and face IDs for picking. Only the
  // material changes. Allocate it once on demand, alongside the sharp edges.
  const contours = new Map<ViewportMeshRecord, import('three').Material[]>();
  const tint = (color:number, opacity:number) => new THREE.MeshBasicMaterial({
    color, transparent:true, opacity, depthWrite:false, side:THREE.DoubleSide,
  });
  let selectingEdge = false;
  const applyDisplay = () => {
    const style = modelDisplay();
    for (const record of records) {
      if (style === 'wire') {
        let contour = contours.get(record);
        if (!contour) {
          contour = [wireContour(THREE, record.edgeMaterial.color),
            tint(VIEWPORT_VISUAL_TOKENS.facePreselection,.38), tint(VIEWPORT_VISUAL_TOKENS.edgeSelection,.54)];
          contours.set(record, contour);
        }
        record.mesh.material = contour;
      } else {
        record.mesh.material = record.materials;
      }
      record.edges.visible = style !== 'shaded' || selectingEdge;
      if (style !== 'wire') record.edgeMaterial.color.setHex(VIEWPORT_VISUAL_TOKENS.edge);
    }
  };
  const detach = mode === 'kompas' && subscribeReferences(applyDisplay);
  if (detach) applyDisplay();

  const accents = mode === 'vassalite' ? null : edgeAccents(THREE, group, records);
  const refresh = (snapshot: Readonly<ViewportSelectionSnapshot>, pick?: CadViewportPick | null,
    fixed?: CadViewportPick | null, picks?: readonly CadViewportPick[]) => {
    if(mode==='vassalite')return;
    if (detach && selectingEdge !== (snapshot.mode === 'edge')) {
      selectingEdge = snapshot.mode === 'edge';
      applyDisplay();
    }
    const ordinaryMode = snapshot.mode === 'none';
    const selectedCandidate = pick === undefined ? snapshot.selectedCommandCandidate : pick;
    const hoverCandidate = snapshot.hoverCandidate;
    accents?.hover(hoverCandidate?.kind === 'edge' ? hoverCandidate : null);
    accents?.select(selectedCandidate?.kind === 'edge' ? selectedCandidate : null);
    for (const record of records) {
      const bodySelected = ordinaryMode && !selectedCandidate
        && Boolean(record.source.bodyId)
        && snapshot.selectedBodyId === record.source.bodyId;
      const bodyHovered = ordinaryMode
        && hoverCandidate?.kind === 'body'
        && hoverCandidate.bodyId === record.source.bodyId;
      for (let index = 0; index < record.source.faceGroups.length; index++) {
        const face = record.source.faceGroups[index];
        const faceSelected = (selectedCandidate?.kind === 'face'
          && selectedCandidate.meshId === record.source.meshId && selectedCandidate.faceIndex === face.faceIndex)
          || (fixed?.kind === 'face' && fixed.meshId === record.source.meshId && fixed.faceIndex === face.faceIndex)
          || picks?.some(p => p.meshId === record.source.meshId && p.faceIndex === face.faceIndex);
        const faceHovered = hoverCandidate?.kind === 'face'
          && hoverCandidate.meshId === record.source.meshId
          && hoverCandidate.faceIndex === face.faceIndex;
        record.mesh.geometry.groups[index].materialIndex = bodySelected || faceSelected
          ? 2
          : bodyHovered || faceHovered ? 1 : 0;
      }
      if (detach && record.mesh.material !== record.materials) {
        record.edgeMaterial.color.setHex(bodySelected
          ? VIEWPORT_VISUAL_TOKENS.faceSelection
          : bodyHovered ? VIEWPORT_VISUAL_TOKENS.facePreselection : VIEWPORT_VISUAL_TOKENS.edge);
      }
      if (fusion) {
        const selected = bodySelected;
        const hovered = bodyHovered;
        const color = selected
          ? FUSION_VISUAL_TOKENS.edgeSelection
          : hovered ? FUSION_VISUAL_TOKENS.edgePreselection : FUSION_VISUAL_TOKENS.edge;
        record.edgeMaterial.color.setHex(color);
        record.edgeMaterial.opacity = selected || hovered
          ? FUSION_VISUAL_TOKENS.edgeHighlightOpacity
          : FUSION_VISUAL_TOKENS.edgeOpacity;
      }
    }
  };

  const dispose = () => {
    accents?.dispose();
    if (detach) detach();
    for (const contour of contours.values()) contour.forEach(material => material.dispose());
    contours.clear();
    for (const record of records) {
      record.mesh.geometry.dispose();
      record.materials.forEach((material) => material.dispose());
      record.edges.geometry.dispose();
      record.edgeMaterial.dispose();
    }
  };

  return { group, records, refresh, dispose, size: accents?.size };
}

export type ViewportMeshLayer = ReturnType<typeof createViewportMeshLayer>;
