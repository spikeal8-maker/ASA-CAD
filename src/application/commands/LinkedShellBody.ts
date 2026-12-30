import type {Construction} from '../../contracts/construction';
import type {ShellGeometry,ShellOrigin} from '../../contracts/construction/bodyShell';
import type {CadPartDocument} from '../../contracts/document';
import {excludedOf,objectsOf,type Block,type Item} from '../../contracts/objects';
import type {CadRenderBounds} from '../../contracts/render';
import {apply,identity,orientation,type V3} from '../../contracts/spatial';
import {objectsFeature} from './ObjectsFeature';
import {createCadId} from '../../contracts/ids';

const size=(b:CadRenderBounds)=>[b.maxX-b.minX,b.maxY-b.minY,b.maxZ-b.minZ];
const anchor=(b:CadRenderBounds)=>[(b.minX+b.maxX)/2,(b.minY+b.maxY)/2,b.minZ];

export function shellSeed(id:ShellOrigin['id'],geometry:ShellGeometry):Block{
  const {bounds,text}=geometry;
  const [width,length,height]=size(bounds),[x,y,z]=anchor(bounds);
  return {id:createCadId('object'),name:'Тело из оболочки',color:'#4199bf',z,
    shape:{kind:'imported',angle:0,cut:false,wall:1,x,y,width,length,height,source:{format:'step',text,shell:{id,bounds}}}};
}

// STEP placement normalizes X and Y around the source centre and uses minZ
// for the base. Preserve each instance's scale, rotation and translation.
function update(body:Block,ids:Set<string>,geometry?:ShellGeometry):Block{
  const p=body.shape,s=p.source;
  if(s?.format!=='step'||!s.shell||!ids.has(s.shell.id))return body;
  if(!geometry)return {...body,shape:{...p,source:{format:'step',text:s.text}}};
  const {bounds,id}=s.shell;
  const original=size(bounds),from=anchor(bounds),to=anchor(geometry.bounds);
  const k=[p.width,p.length,p.height].map((v,i)=>v/original[i]);
  const [width,length,height]=size(geometry.bounds).map((v,i)=>v*k[i]);
  const shift=to.map((v,i)=>(v-from[i])*k[i]*(i===0&&p.flip?-1:1)) as V3;
  const [dx,dy,dz]=apply(orientation(p),apply(p.deform??identity,shift));
  return {...body,z:body.z+dz,shape:{...p,width,length,height,x:p.x+dx,y:p.y+dy,
    source:{format:'step',text:geometry.text,shell:{id,bounds:geometry.bounds}}}};
}

export function checkSize(part:CadPartDocument){
  if(new TextEncoder().encode(JSON.stringify(part)).length>8*1024*1024-8192)
    throw Error('Размер проекта превысит 8 МиБ. Сохраните тело отдельным файлом STEP.');
}

export function rewriteShell(part:CadPartDocument,members:Construction[],geometry?:ShellGeometry){
  const ids=new Set<string>(members.map(s=>s.id));
  const map=(i:Item):Item=>i.children?{...i,children:i.children.map(map)}:update(i,ids,geometry);
  const objects=objectsOf(part)?.map(map);
  if(!objects)throw Error('Не найдены тела оболочки');
  const draft=structuredClone(part);
  const result=objectsFeature(draft,{id:'feature.objects',payload:{objects,excluded:excludedOf(part).map(map)}});
  if(!result.ok||!result.changed)throw Error('Не найдены связанные тела оболочки');
  checkSize(draft);
  Object.assign(part,draft);
  return result;
}
