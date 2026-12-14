import {distance,type DraftEntity,type Point,type DraftGeometry} from '../../../contracts/drafting';
import {delta,dot,translated,vertices} from './geometry';
export function vectorEdit(e:DraftEntity,a:Point,b:Point,copy:boolean):DraftGeometry{
  if(distance(a,b)<1e-5)throw Error('Укажите другую точку');
  if(e.source||e.links?.some(Boolean))throw Error('Выберите геометрию без связей размера');
  const v=delta(a,b);
  if(copy)return translated(e,v);
  const mirror=(p:Point):Point=>{
    const t=2*dot(delta(a,p),v)/dot(v,v);
    return [2*a[0]+v[0]*t-p[0],2*a[1]+v[1]*t-p[1]];
  };
  if(e.type==='ellipse'||e.type==='text'||e.type==='linear')throw Error('Укажите отрезок, контур, окружность или дугу');
  if(e.type==='rectangle')return {...e,type:'polyline',points:vertices(e).map(mirror)};
  const points=e.points.map(mirror);
  if(e.type==='arc')[points[1],points[2]]=[points[2],points[1]];
  return {...e,points};
}
