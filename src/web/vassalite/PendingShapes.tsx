import type { SceneTool } from '../ViewportPresentation';
import type { Draft } from './Inspector';
import {previewEdges} from './ShapeEdges';

/** Keep dropped shapes visible during the first kernel load. Only the command
 * queue creates document objects, every preview is discarded on resolution. */
export function pendingShapes(T:Parameters<SceneTool>[0],scene:Parameters<SceneTool>[1],
  build:(t:typeof T,v:Draft['value'])=>import('three').BufferGeometry){
  const pending=new Map<Draft,()=>void>();
  return function show(items:readonly Draft[]){
    for(const [d,release] of pending){
      if(!items.includes(d)){
        release();pending.delete(d);
      }
    }
    for(const d of items){
      if(pending.has(d))continue;
      const p=d.value;
      const mat=new T.MeshStandardMaterial({color:p.cut?'#8192a3':d.color,roughness:.74,
        transparent:p.cut,opacity:p.cut?.42:1,depthWrite:!p.cut,side:T.DoubleSide});
      mat.emissive.copy(mat.color).multiplyScalar(.105);
      const mesh=new T.Mesh(build(T,p),mat);
      mesh.position.set(p.x,p.y,d.z??0);
      if(p.basis){
        const [u,v,w]=p.basis.map(axis=>new T.Vector3(...axis));
        mesh.setRotationFromMatrix(new T.Matrix4().makeBasis(u,v,w));
      }
      const releaseEdges=p.cut?undefined:previewEdges(T,mesh,!!p.radius);
      pending.set(d,()=>{
        scene.remove(mesh);releaseEdges?.();
        mesh.geometry.dispose();mat.dispose();
      });
      scene.add(mesh);
    }
  };
}
