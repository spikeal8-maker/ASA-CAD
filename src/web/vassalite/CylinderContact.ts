import type {Item} from '../../contracts/objects';
import {checkPrimitive,type Primitive} from '../../contracts/primitive';
import {orientation,minus,dot,times,type V3} from '../../contracts/spatial';
import {circularWall,wallContact,followWall} from '../../contracts/WallLinks';

/** The picked triangle gives a longitude and axial station. Reconstruct the
 * circular section analytically rather than following the faceted normal. */
export function onCylinder(p:Primitive,target:Item|undefined,hit:V3,normal:V3):{value:Primitive;z:number}{
  if(!target?.shape)throw Error('Укажите цилиндр или трубу вне группы');
  const q=target.shape;
  if(!circularWall(q))
    throw Error('Выберите круглый цилиндр или трубу');
  const axis=orientation(q)[2],r=q.width/2;
  const from:V3=[q.x,q.y,target.z];
  const delta=minus(hit,from),h=dot(delta,axis);
  const radial=minus(delta,times(axis,h));
  if(Math.abs(dot(axis,normal))>.5||Math.hypot(...radial)<r*.96||dot(radial,normal)<0)throw Error('Укажите внешнюю боковую стенку');
  const {value,z}=followWall(p,target,wallContact(target,hit));
  checkPrimitive(value,true);
  return {value,z};
}
