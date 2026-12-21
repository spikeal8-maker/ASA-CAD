import type { BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { edgeInk, rimInk, silhouette } from '../preview/modelView';
export { ink, silhouette } from '../preview/modelView';

type Three=typeof import('three');

/** Match the sharp-edge test of ViewportMeshLayer before the kernel is ready.
 * This runs once per new geometry, never per cursor/camera move. */
export function previewEdges(T:Three,mesh:Mesh<BufferGeometry,MeshStandardMaterial>,rounded=false) {
  mesh.material.polygonOffset=true;
  mesh.material.polygonOffsetFactor=mesh.material.polygonOffsetUnits=1;
  const edges=new T.EdgesGeometry(mesh.geometry,25);
  if(!edges.getAttribute('position').count){
    edges.dispose();
    if(!rounded)return ()=>{};
    const material=rimInk(T);
    const rim=silhouette(T,mesh,material);
    return ()=>{mesh.remove(rim);material.dispose();};
  }
  const material=edgeInk(T);
  const lines=new T.LineSegments(edges,material);
  lines.renderOrder=mesh.renderOrder+1;
  mesh.add(lines);
  return ()=>{mesh.remove(lines);edges.dispose();material.dispose();};
}
