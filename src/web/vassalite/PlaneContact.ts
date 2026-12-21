import { axialScale } from '../../contracts/primitive';
import {detailSupport,hasDetails} from '../../contracts/ShapeDetails';
import type { Item } from '../../contracts/objects';
import type { CadRenderMesh } from '../../contracts/render';
import { compose, dot, orientation, project, type V3 } from '../../contracts/spatial';

/** Minimum signed coordinate on the normal. Axis-aligned planes can use exact
 * kernel bounds even for cuts. Avoid tessellation error on curved primitives. */
export function support(item:Item,n:V3,meshes:Map<string,CadRenderMesh>):number{
  if(item.children&&item.mode==='group')return Math.min(...item.children.map(c=>support(c,n,meshes)));
  const mesh=meshes.get(item.id);
  const b=mesh?.objectBounds;
  if(b){
    const k=n.findIndex(value=>Math.abs(value)>.999999999999);
    if(k>=0)return n[k]>0?[b.minX,b.minY,b.minZ][k]:-[b.maxX,b.maxY,b.maxZ][k];
  }
  if(!item.children){
    const p=item.shape;
    const [x,u,v]=project(p.deform?compose(orientation(p),p.deform):orientation(p),n);
    const [,sy,sz]=p.independent?axialScale(p):[1,1,1];
    const y=u*sy,z=v*sz,norm=Math.hypot(x,y,z);
    const base=dot(n,[p.x,p.y,item.z]),r=p.width/2,d=Math.hypot(x,y);
    if(hasDetails(p))return base+detailSupport(p,x,y,z);
    switch(p.kind){
      case 'box':return base-r*Math.abs(x)-p.length/2*Math.abs(y)+Math.min(0,z*p.height);
      case 'sphere':return base+r*(z-norm);
      case 'cone':return base+Math.min(-d*r,z*p.height);
      case 'dome':return base-r*(z<0?norm:d);
      case 'cylinder':case 'tube':return base-r*d+Math.min(0,z*p.height);
      case 'torus':return base+(z-norm)*p.wall/2-d*(r-p.wall/2);
      case 'arch':{
        const rise=p.archRatio?p.height*p.archRatio:r;
        return base-Math.abs(y)*p.length/2+(z<0?z*(p.height-rise)-Math.hypot(r*x,rise*z):-r*Math.abs(x));
      }
    }
  }
  // Inclined plane against a resolved boolean or a faceted solid.
  let low=Infinity;
  const p=mesh?.positions;
  if(p)for(let k=0;k<p.length;k+=3)low=Math.min(low,n[0]*p[k]+n[1]*p[k+1]+n[2]*p[k+2]);
  return low;
}
