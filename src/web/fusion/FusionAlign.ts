import type {Item} from '../../contracts/objects';
import type {CadRenderMesh,CadRenderFaceGroup} from '../../contracts/render';
import {compose,cross,dot,identity,minus,plus,spin,times,unit,type Basis,type V3} from '../../contracts/spatial';
import {rigid} from '../vassalite/spatialItems';
import {meshSource} from './FusionMeshExport';

interface Anchor {name:string;point:V3;normal?:V3}
export interface BodyPick {item:Item;anchors:Anchor[]}
export interface Alignment {
  from:string;to:string;fromAnchor:number;toAnchor:number;offset:number;
  flip:boolean;turn:number;axes:boolean[];
}
export interface Placement {id:string;origin:V3;delta:V3;matrix:Basis}
const clean=(v:V3)=>v.map(n=>Number(n.toFixed(6))||0) as V3;
const length=(v:V3)=>Math.hypot(...v);
const axisName=(normal:V3)=>{
  const i=normal.findIndex(v=>Math.abs(v)>.999999);
  return i<0?'наклонная':(normal[i]>0?'+':'−')+'XYZ'[i];
};

// Groups refer to the active tessellation only. Never persist a face index.
// Reject curved groups and accumulate projected area, not vertex counts.
function plane(mesh:CadRenderMesh,group:CadRenderFaceGroup):Anchor|null{
  const {positions,indices}=mesh;
  const vertex=(i:number):V3=>{
    const k=indices[i]*3;
    return [positions[k],positions[k+1],positions[k+2]];
  };
  let area=0,centroid:V3=[0,0,0],normal:V3|undefined;
  const origin=vertex(group.start);
  for(let i=group.start;i<group.start+group.count;i+=3){
    const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
    const n=cross(minus(b,a),minus(c,a));
    const weight=length(n);
    if(!weight)continue;
    normal??=unit(n);
    if(dot(normal,n)<weight*.999999)return null;
    for(const point of [a,b,c]){
      const v=minus(point,origin);
      if(Math.abs(dot(normal,v))>Math.max(.00001,length(v)*1e-6))return null;
    }
    area+=weight;
    centroid=plus(centroid,times(plus(plus(a,b),c),weight/3));
  }
  if(!normal||!area)return null;
  const point=clean(times(centroid,1/area));
  return {point,normal,name:'Грань '+axisName(normal)+' · '+point.map(n=>+n.toFixed(3)).join(' / ')};
}

export function bodyPicks(items:Item[]):BodyPick[]{
  const available=meshSource();
  if(!available)return [];
  const meshes=new Map(available.entries.map(entry=>[entry.mesh.meshId,entry.mesh]));
  function collect(item:Item):CadRenderMesh[]{
    if(item.children&&item.mode==='group')return item.children.flatMap(collect);
    const mesh=meshes.get(item.id);
    return mesh?.objectBounds?[mesh]:[];
  }
  return items.flatMap(item=>{
    const parts=collect(item);
    if(!parts.length)return [];
    const mid=(low:'minX'|'minY'|'minZ',high:'maxX'|'maxY'|'maxZ')=>
      (Math.min(...parts.map(m=>m.objectBounds![low]))+Math.max(...parts.map(m=>m.objectBounds![high])))/2;
    const point:V3=[mid('minX','maxX'),mid('minY','maxY'),mid('minZ','maxZ')];
    const anchors:Anchor[]=[{point,name:'Центр габаритов'}];
    for(const mesh of parts)for(const group of mesh.faceGroups){
      const face=plane(mesh,group);
      if(face)anchors.push(face);
    }
    return [{item,anchors}];
  });
}

function orient(from:V3,to:V3):Basis{
  const axis=cross(from,to);
  if(length(axis)<1e-9){
    if(dot(from,to)>0)return identity;
    return spin(unit(cross(from,Math.abs(from[0])<.9?identity[0]:identity[1])),180);
  }
  return spin(unit(axis),Math.atan2(length(axis),dot(from,to))*180/Math.PI);
}

export function placement(picks:BodyPick[],v:Alignment):Placement|string{
  const source=picks.find(b=>b.item.id===v.from)?.anchors[v.fromAnchor];
  const target=picks.find(b=>b.item.id===v.to)?.anchors[v.toAnchor];
  if(!source||!target||v.from===v.to)return 'Выберите два разных тела';
  const from=source.normal,to=target.normal;
  if(to&&(!Number.isFinite(v.offset)||Math.abs(v.offset)>100000))return 'Проверьте смещение';
  const end=to?plus(target.point,times(to,v.offset)):target.point;
  let delta=minus(end,source.point);
  if(!from&&!to)delta=delta.map((n,i)=>v.axes[i]?n:0) as V3;
  const matrix=from&&to?compose(spin(to,v.turn),orient(from,v.flip?to:times(to,-1))):identity;
  if(length(delta)<1e-8&&matrix.every((axis,i)=>length(minus(axis,identity[i]))<1e-8))
    return 'Тела уже выровнены. Измените параметры.';
  return {id:v.from,origin:source.point,delta:clean(delta),matrix};
}

export function placeBody(items:Item[],position:Placement):Item[]{
  const {id,origin,matrix,delta}=position;
  return items.map(c=>c.id===id?rigid(c,origin,matrix,delta,false,matrix===identity?0:undefined):c);
}
