import type {BufferGeometry,Matrix4,Mesh,MeshBasicMaterial,Scene} from 'three';

type Three=typeof import('three');
type Shape={positions:Float32Array;transform?:Matrix4};
const direction=[.65,-1,.74] as const;

/** Fit the projected vertices, including assembly placements. The same
 * projection and margin are used by the saved raster, hover and dialog. */
export function frameModel(T:Three,shapes:Shape[]){
  const camera=new T.OrthographicCamera();
  camera.up.set(0,0,1);
  const eye=new T.Vector3(...direction).normalize();
  camera.position.copy(eye);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const bounds=new T.Box3(),point=new T.Vector3();
  for(const {positions:p,transform} of shapes){
    const view=camera.matrixWorldInverse.clone();
    if(transform)view.multiply(transform);
    for(let i=0;i<p.length;i+=3)bounds.expandByPoint(point.fromArray(p,i).applyMatrix4(view));
  }
  const span=bounds.getSize(new T.Vector3());
  const center=bounds.getCenter(new T.Vector3()).applyMatrix4(camera.matrixWorld);
  const depth=span.length();
  if(!Number.isFinite(depth)||depth<=0)throw Error('Empty model');
  camera.near=0;
  camera.far=4*depth;
  function pose(x=0,y=0){
    const yaw=Math.atan2(eye.x,-eye.y)+x*Math.PI/5;
    const pitch=Math.asin(eye.z)-y*.65;
    const c=Math.cos(pitch);
    camera.position.set(c*Math.sin(yaw),-c*Math.cos(yaw),Math.sin(pitch)).multiplyScalar(2*depth).add(center);
    camera.lookAt(center);
  }
  // Hold the initial scale as the user orbits. Enlarge the field only
  // where the rotated geometry would reach the canvas edge. Pan and the
  // user's explicit zoom remain independent of this projection.
  function rotatedExtent(aspect:number){
    camera.updateMatrixWorld();
    const origin=center.clone().applyMatrix4(camera.matrixWorldInverse);
    const view=new T.Matrix4();
    let x=0,y=0;
    for(const {positions:p,transform} of shapes){
      view.copy(camera.matrixWorldInverse);
      if(transform)view.multiply(transform);
      const e=view.elements,dx=e[12]-origin.x,dy=e[13]-origin.y;
      for(let i=0;i<p.length;i+=3){
        const a=p[i],b=p[i+1],c=p[i+2];
        x=Math.max(x,Math.abs(a*e[0]+b*e[4]+c*e[8]+dx));
        y=Math.max(y,Math.abs(a*e[1]+b*e[5]+c*e[9]+dy));
      }
    }
    return Math.max(x/aspect,y);
  }
  function fit(w:number,h:number,rotated=false){
    const aspect=w/h;
    const nominal=Math.max(span.x/aspect,span.y)*.575;
    const half=rotated?Math.max(nominal,rotatedExtent(aspect)*1.075):nominal;
    if(camera.right===half*aspect&&camera.top===half)return;
    camera.left=-half*aspect;
    camera.right=half*aspect;
    camera.top=half;
    camera.bottom=-half;
    camera.updateProjectionMatrix();
  }
  pose();
  return {camera,center,fit,pose};
}

export function lightModel(T:Three,scene:Scene){
  const key=new T.DirectionalLight(0xfffaf2,2);
  key.position.set(-3,-5,7);
  const fill=new T.DirectionalLight(0xe7f2ff,.76);
  fill.position.set(4,2,3);
  scene.add(new T.HemisphereLight(0xffffff,0xb5c4d4,1.62),key,fill);
}

export function finish(T:Three,color:string|import('three').Color,opacity=1){
  return new T.MeshStandardMaterial({
    color,roughness:.66,metalness:.06,side:T.DoubleSide,
    transparent:opacity<1,opacity,depthWrite:opacity===1,
    polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1,
  });
}

export const ink='#1c2939';
export function edgeInk(T:Three){
  return new T.LineBasicMaterial({color:ink,transparent:true,opacity:.93,depthWrite:false});
}

export function rimInk(T:Three){
  return new T.MeshBasicMaterial({color:ink,side:T.BackSide,depthWrite:false,transparent:true});
}

/** A back-face silhouette for selection and smooth solids without sharp edges.
 * The parent owns the geometry. Cards use the final image height in place of
 * the unrelated editor canvas size when rendering to a supersampled target. */
export function silhouette(T:Three,parent:Mesh,material:MeshBasicMaterial,selection?:MeshBasicMaterial,height?:number) {
  const rim=new T.Mesh(parent.geometry,material);
  if(!parent.geometry.boundingSphere)parent.geometry.computeBoundingSphere();
  const sphere=parent.geometry.boundingSphere!;
  const point=new T.Vector3();
  rim.renderOrder=parent.renderOrder+1;
  rim.onBeforeRender=(renderer,_,camera)=>{
    const distance=point.copy(sphere.center).applyMatrix4(parent.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    const m=camera.projectionMatrix.elements;
    const px=height||renderer.domElement.clientHeight||renderer.domElement.height;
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

/** Share materials across the whole preview, including assembly occurrences. */
export function previewContours(T:Three,height?:number){
  let edge:ReturnType<typeof edgeInk>|undefined,rim:MeshBasicMaterial|undefined;
  return {
    add(body:Mesh,lines?:BufferGeometry){
      if(lines?.getAttribute('position').count)body.add(new T.LineSegments(lines,edge??=edgeInk(T)));
      else silhouette(T,body,rim??=rimInk(T),undefined,height);
    },
    dispose(){edge?.dispose();rim?.dispose();},
  };
}
