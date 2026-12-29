import type { CadPoint2 as P, CadSketch } from '../contracts/sketch';
import { createCadId, type CadSketchEntityId } from '../contracts/ids';
import type { Box2, ProjectionLink } from '../contracts/projectionLinks';
import type { CadRenderModel } from '../contracts/render';
import type { CadSketchPlaneFrame as Frame } from '../contracts/sketchWorkplane';
import { reframe } from './ProjectionIdentity';
import { projectSketch } from './SketchProjection';
import type { Edge } from './SketchShapeMath';
import { projectedCurves } from './ProjectedCurves';
import { shapeGeometry } from './SketchShapeGeometry';

export function projectionBox(paths:readonly (readonly P[])[]):Box2{
  const points=paths.flat(),x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
}

function unit(p:P,b:Box2):P{
  return [(p[0]-b[0])/(b[2]-b[0]||1),(p[1]-b[1])/(b[3]-b[1]||1)];
}
const length=(p:P,q:P)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
function normalized(e:Edge,box:Box2):[P,P]{
  if(e.type==='line')return [unit(e.data.from,box),unit(e.data.to,box)];
  const center=unit(e.data.center,box);
  const r=e.type==='circle'?e.data.diameter/2:e.data.radius;
  return [center,[r/(box[2]-box[0]||1),r/(box[3]-box[1]||1)]];
}

function sameEdge(a:Edge,b:Edge){
  const eps=1e-5;
  if(a.type==='line'&&b.type==='line'){
    const {from:p,to:q}=a.data,{from:u,to:v}=b.data;
    return Math.min(length(p,u)+length(q,v),length(p,v)+length(q,u))<eps;
  }
  if(a.type==='line'||b.type==='line'||length(a.data.center,b.data.center)>eps)return false;
  if(a.type==='arc'&&b.type==='arc')
    return Math.abs(a.data.radius-b.data.radius)<eps&&Math.abs(a.data.startAngle-b.data.startAngle)<eps&&
      Math.abs(a.data.endAngle-b.data.endAngle)<eps;
  return a.type==='circle'&&b.type==='circle'&&Math.abs(a.data.diameter-b.data.diameter)<eps;
}

function counts(edges:Edge[]):[number,number,number]{
  const c:[number,number,number]=[0,0,0];
  for(const e of edges)c[e.type==='line'?0:e.type==='circle'?1:2]++;
  return c;
}

function rank(e:Edge,edges:Edge[]):[number,number]|undefined{
  if(e.type!=='circle')return;
  let outer=0,count=0;
  for(const other of edges)if(other.type==='circle'&&length(e.data.center,other.data.center)<1e-5){
    count++;
    if(other.data.diameter>e.data.diameter)outer++;
  }
  return [outer,count];
}

/** Resolve an initial selection from "all bodies" against each individual
 * body. Losing one body must never rebind a selected edge to a similar one. */
function pinSelection(s:CadSketch,p:ProjectionLink,model:CadRenderModel,frame:Frame){
  const entities=new Map(s.entities.map(e=>[e.id,e]));
  const matches=new Map<CadSketchEntityId,ProjectionLink[]>();
  const groups:ProjectionLink[]=[];
  for(const [i,m] of model.meshes.entries()){
    const paths=projectSketch(p.mode,model,frame,i,p.option);
    if(!paths.length)continue;
    const input={sketchId:s.id,mode:p.mode,points:[],outlines:paths,construction:p.construction};
    const edges=p.analytic?projectedCurves(input,model,frame,i):shapeGeometry(input);
    const group:ProjectionLink={...p,mesh:m.meshId,box:projectionBox(paths),outputs:[]};
    const rims:NonNullable<ProjectionLink['rims']>=[];
    for(const id of p.outputs){
      const edge=entities.get(id)!;
      if(!edges.some(e=>sameEdge(edge,e)))continue;
      group.outputs.push(id);
      const r=rank(edge,edges);
      if(r)rims.push([id,...r]);
      matches.set(id,[...matches.get(id)??[],group]);
    }
    if(group.outputs.length){
      if(groups.length)group.id=createCadId('projection');
      if(rims.length)group.rims=rims;
      if(group.outputs.length<edges.length)group.subset=true;
      if(group.subset)group.edgeCounts=counts(edges);
      groups.push(group);
    }
  }
  if(p.outputs.some(id=>matches.get(id)?.length!==1))
    throw Error('Укажите тело в списке. Рёбра перекрываются или видны частично');
  const list=s.projections!;
  list.splice(list.indexOf(p),1,...groups);
}

/** Never use tessellation order as a persistent reference. Reversal of an
 * edge must also preserve the meaning of its start/end point constraints. */
export function refreshProjection(s:CadSketch,p:ProjectionLink,model:CadRenderModel,frame:Frame,creating:boolean,prior?:Frame){
  if(creating&&p.mesh===undefined&&model.meshes.length===1)p.mesh=model.meshes[0].meshId;
  if(p.mesh===undefined){
    if(!creating)throw Error('Для выбранных рёбер укажите тело заново');
    return pinSelection(s,p,model,frame);
  }
  const index=p.mesh===undefined?-1:model.meshes.findIndex(m=>m.meshId===p.mesh);
  if(p.mesh!==undefined&&index<0)throw Error('Тело проекции удалено. Сначала разорвите связь');
  const outlines=projectSketch(p.mode,model,frame,index,p.option);
  const input={sketchId:s.id,mode:p.mode,points:[],outlines,construction:p.construction};
  const edges=p.analytic?projectedCurves(input,model,frame,index):shapeGeometry(input);
  const box=projectionBox(outlines);
  const move=prior&&reframe(prior,frame);
  const current=counts(edges);
  const sameSet=p.edgeCounts?.every((n,i)=>n===current[i]);
  const units=edges.map(e=>normalized(e,box));
  const ranks=edges.map(e=>rank(e,edges));
  const rims:NonNullable<ProjectionLink['rims']>=[];
  const map=new Map(s.entities.map(e=>[e.id,e]));
  const taken=new Set<number>(),outputs:CadSketchEntityId[]=[];
  const lost=()=>Error('Ребро проекции изменилось или неоднозначно. Разорвите связь и укажите его заново');
  for(const id of p.outputs){
    const original=map.get(id);
    if(!original)throw lost();
    const e=move?move(original):original;
    const [a,b]=normalized(e,move?box:p.box);
    const rim=p.rims?.find(r=>r[0]===id);
    let at=-1,reverse=false,best=Infinity,second=Infinity;
    for(const [i,[u,v]] of units.entries()){
      const x=length(a,u)+length(b,v),y=length(a,v)+length(b,u);
      const candidate=edges[i];
      if(candidate.type!==e.type)continue;
      if(rim&&ranks[i]&&(rim[1]!==ranks[i]![0]||rim[2]!==ranks[i]![1])&&
          (p.subset||!sameEdge(e,candidate)))continue;
      let d=e.type==='line'?Math.min(x,y):length(a,u)+.3*length(b,v);
      if(e.type==='arc'&&candidate.type==='arc')
        d+=Math.abs(Math.sin((candidate.data.startAngle-e.data.startAngle)/2))+
          Math.abs(Math.sin((candidate.data.endAngle-e.data.endAngle)/2));
      // A filtered projection has no other output IDs to claim neighbouring
      // edges. Require a unique exact or box-relative correspondence, never
      // a nearest neighbour. A bore can resize in its original coaxial slot.
      if(p.subset){
        const exact=sameEdge(e,candidate);
        const radial=e.type==='circle'&&rim&&length(a,u)<1e-6;
        if(!exact&&(!sameSet||!(radial||d<1e-6)))continue;
        if(exact&&e.type==='line'&&candidate.type==='line'){
          const {from,to}=e.data;
          reverse=length(from,candidate.data.to)<length(to,candidate.data.to);
        }else reverse=y<x;
        if(at>=0)throw lost();
        at=i;best=0;
        continue;
      }
      if(d<best){second=best;at=i;reverse=y<x;best=d;}
      else if(d<second)second=d;
    }
    if(at<0||taken.has(at)||best>.18||second-best<1e-7){
      if(p.subset)throw lost();
      map.delete(id);
      continue;
    }
    taken.add(at);outputs.push(id);
    if(ranks[at])rims.push([id,...ranks[at]!]);
    const edge=edges[at];
    if(reverse&&edge.type==='line')edge.data={...edge.data,from:edge.data.to,to:edge.data.from};
    map.set(id,{...edge,id});
  }
  if(!p.subset)for(const [i,e] of edges.entries())if(!taken.has(i)){
    const id=createCadId<CadSketchEntityId>('entity');
    map.set(id,{id,...e});
    if(ranks[i])rims.push([id,...ranks[i]!]);
    outputs.push(id);
  }
  s.entities=[...map.values()];
  p.box=box;
  p.outputs=outputs;
  if(p.subset)p.edgeCounts=current;
  if(rims.length)p.rims=rims;else delete p.rims;
}
