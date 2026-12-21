import type { BufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { edgeInk } from '../preview/modelView';

type Three=typeof import('three');
export const ink='#1c2939';

/** A back-face silhouette for selection and for smooth boxes without sharp edges.
 * The parent owns the geometry. Scale about its centre, in screen pixels. */
export function silhouette(T:Three,parent:Mesh,material:MeshBasicMaterial,selection?:MeshBasicMaterial) {
  const rim=new T.Mesh(parent.geometry,material);
  if(!parent.geometry.boundingSphere)parent.geometry.computeBoundingSphere();
  const sphere=parent.geometry.boundingSphere!;
  const point=new T.Vector3();
  rim.renderOrder=parent.renderOrder+1;
  rim.onBeforeRender=(renderer,_,camera)=>{
    const distance=point.copy(sphere.center).applyMatrix4(parent.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    const m=camera.projectionMatrix.elements;
    const px=renderer.domElement.clientHeight||renderer.domElement.height;
    const width=rim.material===selection?4:1;
    const scale=width*2*(m[15]===1?1:Math.abs(distance))/
      Math.max(1,px*m[5]*sphere.radius);
    rim.scale.setScalar(1+scale);
    rim.position.copy(sphere.center).multiplyScalar(-scale);
    rim.updateMatrixWorld(true);
  };
  parent.add(rim);
  return rim;
}

/** Match the sharp-edge test of ViewportMeshLayer before the kernel is ready.
 * This runs once per new geometry, never per cursor/camera move. */
export function previewEdges(T:Three,mesh:Mesh<BufferGeometry,MeshStandardMaterial>,rounded=false) {
  mesh.material.polygonOffset=true;
  mesh.material.polygonOffsetFactor=mesh.material.polygonOffsetUnits=1;
  const edges=new T.EdgesGeometry(mesh.geometry,25);
  if(!edges.getAttribute('position').count){
    edges.dispose();
    if(!rounded)return ()=>{};
    const material=new T.MeshBasicMaterial({color:ink,side:T.BackSide,depthWrite:false,transparent:true});
    const rim=silhouette(T,mesh,material);
    return ()=>{mesh.remove(rim);material.dispose();};
  }
  const material=edgeInk(T);
  const lines=new T.LineSegments(edges,material);
  lines.renderOrder=mesh.renderOrder+1;
  mesh.add(lines);
  return ()=>{mesh.remove(lines);edges.dispose();material.dispose();};
}
