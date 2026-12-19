import type {Item} from '../../contracts/objects';
import {checkPrimitive,type Primitive} from '../../contracts/primitive';
import {orientation,plus,minus,dot,times,cross,unit,type V3} from '../../contracts/spatial';

/** The picked triangle gives a longitude and axial station. Reconstruct the
 * circular section analytically rather than following the faceted normal. */
export function onCylinder(p:Primitive,target:Item|undefined,hit:V3,normal:V3):{value:Primitive;z:number}{
  if(!target?.shape)throw Error('Укажите цилиндр или трубу вне группы');
  const q=target.shape;
  if(q.cut||q.deform||!['cylinder','tube'].includes(q.kind)||(q.independent&&Math.abs(q.width-q.length)>1e-6))
    throw Error('Выберите круглый цилиндр или трубу');
  const axis=orientation(q)[2],r=q.width/2;
  const from:V3=[q.x,q.y,target.z];
  const delta=minus(hit,from),h=dot(delta,axis);
  const radial=minus(delta,times(axis,h));
  if(Math.abs(dot(axis,normal))>.5||Math.hypot(...radial)<r*.96||dot(radial,normal)<0)throw Error('Укажите внешнюю боковую стенку');
  const n=unit(radial);
  const scale=Math.min(1,q.height*.98/p.length,Math.PI*1.9*r/p.width);
  const half=p.length*scale/2;
  const at=plus(from,times(axis,Math.max(half,Math.min(q.height-half,h))));
  const [x,y,z]=plus(at,times(n,r));
  const value:Primitive={...p,x,y,angle:0,basis:[unit(cross(axis,n)),axis,n],
    width:p.width*scale,length:p.length*scale,wrapRadius:r,deform:undefined};
  checkPrimitive(value,true);
  return {value,z};
}
