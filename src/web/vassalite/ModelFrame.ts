import type {ViewportMeshRecord} from '../viewport/ViewportMeshLayer';

type Three=typeof import('three');

/** Keep the normal workplane until the solids would extend beyond its
 * view. Fit the vertices, including their depth, without moving the model. */
export function modelFrame(T:Three,records:ViewportMeshRecord[],aspect:number,tan:number,
  pitch:number,matDistance:number,orthographic:boolean){
  const visible=records.filter(r=>r.mesh.visible);
  const c=Math.cos(pitch),s=Math.sin(pitch);
  const ty=tan*.86,tx=ty*aspect;
  function outside({source:{positions:p}}:ViewportMeshRecord){
    for(let i=0;i<p.length;i+=3){
      const y=p[i+1],z=p[i+2];
      const depth=matDistance+(orthographic?0:y*c-z*s);
      if(Math.abs(p[i])>depth*tx||Math.abs(y*s+z*c)>depth*ty)return true;
    }
    return false;
  }
  if(!visible.some(outside))return;

  const eye=new T.Vector3(.65,-1,.74).normalize();
  const right=new T.Vector3(-eye.y,eye.x,0).normalize();
  const up=new T.Vector3().crossVectors(eye,right);
  const point=new T.Vector3();
  let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
  for(const {source:{positions:p}} of visible){
    for(let i=0;i<p.length;i+=3){
      point.fromArray(p,i);
      const x=point.dot(right),y=point.dot(up),z=point.dot(eye);
      const near=orthographic?0:z;
      // Project each point onto the four side planes of the frustum.
      minX=Math.min(minX,x-near*tx);maxX=Math.max(maxX,x+near*tx);
      minY=Math.min(minY,y-near*ty);maxY=Math.max(maxY,y+near*ty);
      minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
    }
  }
  const mid=(minZ+maxZ)/2;
  const target=right.multiplyScalar((minX+maxX)/2).addScaledVector(up,(minY+maxY)/2).addScaledVector(eye,mid);
  const front=Math.max((maxX-minX)/(2*tx),(maxY-minY)/(2*ty));
  const distance=Math.max(.1,(maxZ-minZ)*.55,front-(orthographic?0:mid));
  return {target,offset:eye.multiplyScalar(distance)};
}
