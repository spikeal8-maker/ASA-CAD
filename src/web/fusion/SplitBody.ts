import type {Item} from '../../contracts/objects';
import {remapWalls} from '../../contracts/WallLinks';
import {fresh,join,transform} from '../vassalite/arrange';
import {meshSource} from './FusionMeshExport';
import {extents} from './SelectionGeometry';

/** Intersect two independent copies with half-spaces extended past the body.
 * The kernel performs both intersections in the same feature transaction. */
export function splitBody(item:Item,axis:0|1|2,offset:number){
  const mesh=meshSource()?.entries.find(r=>r.mesh.meshId===item.id)?.mesh;
  if(!mesh)throw Error('Выберите отдельное видимое тело');
  const {center,x,y,z,diagonal}=extents(mesh);
  const dim=[x,y,z],span=dim[axis]/2;
  if(!Number.isFinite(offset)||Math.abs(offset)>=span-1e-6)throw Error('Смещение должно быть меньше половины размера тела · '+span);
  const margin=Math.max(1,diagonal*.01);
  const copy=transform(item,{},0,undefined,true);
  remapWalls([item],[copy]);
  return [item,copy].map((original,i)=>{
    const dims=dim.map(d=>d+2*margin),position=[...center];
    dims[axis]=span+(i?-offset:offset)+margin;
    position[axis]+=offset+(i?1:-1)*dims[axis]/2;
    const tool:Item={id:fresh(),name:'Область сечения',color:item.color,z:position[2]-dims[2]/2,
      shape:{kind:'box',width:dims[0],length:dims[1],height:dims[2],
        x:position[0],y:position[1],angle:0,wall:1,cut:false}};
    const joined=join([original,tool],'common',item.name.slice(0,90)+' · '+(i+1));
    return {...joined,transparent:item.transparent,opacity:item.opacity};
  });
}
