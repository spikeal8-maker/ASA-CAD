import type {CadRenderMesh,CadViewportPick} from '../../contracts/render';
import type {ViewportMeshRecord} from '../viewport/ViewportMeshLayer';
import {boundarySegments} from '../viewport/ViewportBoundaries';

type Body = Pick<CadRenderMesh,'meshId'|'bodyId'> & {kind:'body'};
export type Target=CadViewportPick|Body;
export type Kind=Target['kind'];
export type SceneBody=Pick<ViewportMeshRecord,'source'|'boundary'>;
export const allKinds:readonly Kind[]=['body','face','edge'];

export function body({meshId,bodyId}:CadRenderMesh):Body{
  return {meshId,bodyId,kind:'body'};
}

export function key(p:Target){
  return p.kind+':'+p.meshId+(p.kind==='body'?'':':'+(p.faceIndex??p.segmentIndex));
}

export function canonical(p:Target,record:SceneBody):Target{
  if(p.kind!=='edge'||p.segmentIndex==null||!record.boundary)return p;
  const segmentIndex=record.boundary.chain(p.segmentIndex)[0];
  return segmentIndex===p.segmentIndex?p:{...p,segmentIndex};
}

export function combine(current:Target[],incoming:Target[],logic:'replace'|'add'|'toggle'){
  const joined=new Map((logic==='replace'?[]:current).map(p=>[key(p),p]));
  for(const p of incoming){
    const id=key(p);
    if(logic==='toggle'&&joined.has(id))joined.delete(id);
    else joined.set(id,p);
  }
  return [...joined.values()];
}

/** Transient targets are local to the current render model. Modeling commands
 * still capture stable points through the CAD application when they run. */
export function* candidates({source:m,boundary}:SceneBody,types:readonly Kind[]):Generator<Target>{
  const {meshId,bodyId,sourceFeatureId,indices,positions}=m;
  if(types.includes('body'))yield body(m);
  if(types.includes('face'))for(const {faceIndex,start,count} of m.faceGroups){
    if(count<3)continue;
    const point:[number,number,number]=[0,0,0];
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)point[j]+=positions[3*indices[start+i]+j]/3;
    yield {kind:'face',meshId,bodyId,sourceFeatureId,faceIndex,point};
  }
  if(types.includes('edge')&&boundary){
    const p=boundary.positions;
    for(let i=0;i<p.length;i+=6){
      const segmentIndex=i/3;
      if(boundary.chain(segmentIndex)[0]!==segmentIndex)continue;
      const point:[number,number,number]=[(p[i]+p[i+3])/2,(p[i+1]+p[i+4])/2,(p[i+2]+p[i+5])/2];
      yield {kind:'edge',meshId,bodyId,sourceFeatureId,segmentIndex,point};
    }
  }
}

/** Flood the actual triangulated solid's face graph. Tangent seams are
 * traversable. A curved edge blocks its entire chain, not one display chord. */
export function growFaces(record:SceneBody,barriers:Target[],seed:Target|null):CadViewportPick[]{
  if(seed?.kind!=='face'||seed.faceIndex==null||seed.meshId!==record.source.meshId)return [];
  const blocked=new Set<number>(),edges=new Set<number>();
  for(const p of barriers){
    if(p.meshId!==seed.meshId)return [];
    if(p.kind==='face'&&p.faceIndex!=null)blocked.add(p.faceIndex);
    if(p.kind==='edge'&&p.segmentIndex!=null&&record.boundary)
      for(const i of record.boundary.chain(p.segmentIndex))edges.add(i);
  }
  if(!blocked.size&&!edges.size||blocked.has(seed.faceIndex))return [];
  const graph=new Map<number,number[]>();
  function link(from:number,to:number){
    const links=graph.get(from)??[];
    links.push(to);
    graph.set(from,links);
  }
  boundarySegments(record.source,(a,b,segment)=>{
    if(segment!==null&&edges.has(segment)||blocked.has(a)||blocked.has(b))return;
    link(a,b);link(b,a);
  });
  const result=new Set([seed.faceIndex]);
  for(const f of result)for(const other of graph.get(f)??[])result.add(other);
  const items:CadViewportPick[]=[];
  for(const p of candidates(record,['face']))if(p.kind==='face'&&result.has(p.faceIndex!))items.push(p);
  return items;
}

export function extents(m:CadRenderMesh){
  let x=Infinity,y=Infinity,z=Infinity,X=-Infinity,Y=-Infinity,Z=-Infinity;
  if(m.objectBounds){
    ({minX:x,minY:y,minZ:z,maxX:X,maxY:Y,maxZ:Z}=m.objectBounds);
  }else{
    const p=m.positions;
    for(let i=0;i<p.length;i+=3){
      x=Math.min(x,p[i]);y=Math.min(y,p[i+1]);z=Math.min(z,p[i+2]);
      X=Math.max(X,p[i]);Y=Math.max(Y,p[i+1]);Z=Math.max(Z,p[i+2]);
    }
  }
  return {center:[(x+X)/2,(y+Y)/2,(z+Z)/2] as const,x:X-x,y:Y-y,z:Z-z,diagonal:Math.hypot(X-x,Y-y,Z-z)};
}

export function matchesName(name:string,query:string){
  const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е');
  return !!query.trim()&&fold(name).includes(fold(query.trim()));
}
