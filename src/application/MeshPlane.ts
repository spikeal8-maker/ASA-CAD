import {checkSource,facetBounds,type FacetSource} from '../contracts/importedBody';
import {cross,dot,minus,plus,times,unit,type V3} from '../contracts/spatial';
import {point} from './MeshOperations';

export type Axis=0|1|2;
export function meshPlane(s:FacetSource,axis:Axis,offset:number){
  const b=facetBounds(s.vertices);
  const a=[b.minX,b.minY,b.minZ][axis],z=[b.maxX,b.maxY,b.maxZ][axis];
  if(!Number.isFinite(offset)||Math.abs(offset)>=(z-a)/2-1e-6)throw Error('Плоскость должна проходить внутри тела');
  return (a+z)/2+offset;
}

export function clipMesh(s:FacetSource,axis:Axis,level:number,side:-1|1){
  const vertices:number[]=[],indices:number[]=[],vertexIds=new Map<string,number>(),rim=new Map<number,number>();
  const groups:number[]=[];
  const onPlane=(p:V3)=>Math.abs(p[axis]-level)<1e-8;
  const boundary=()=>Error('У разреза несколько контуров или разветвление. Измените смещение');
  const index=(p:V3)=>{
    const key=p.map(n=>Math.round(n*1e8)).join();
    let id=vertexIds.get(key);
    if(id===undefined){
      id=vertices.length/3;vertexIds.set(key,id);
      vertices.push(...p);
    }
    return id;
  };
  for(let i=0;i<s.indices.length;i+=3){
    const row=s.indices.slice(i,i+3).map(n=>point(s.vertices,n));
    if(row.every(onPlane))throw Error('Плоскость совпадает с гранью. Измените смещение');
    const clipped:V3[]=[];
    for(let k=0;k<3;k++){
      const a=row[k],b=row[(k+1)%3],u=a[axis]-level,v=b[axis]-level;
      if(onPlane(a)||side*u>0)clipped.push(a);
      if(!onPlane(a)&&!onPlane(b)&&u*v<0){
        const p=plus(a,times(minus(b,a),u/(u-v)));
        p[axis]=level;clipped.push(p);
      }
    }
    if(clipped.length<3)continue;
    const ids=clipped.map(index);
    for(let k=1;k+1<ids.length;k++){
      indices.push(ids[0],ids[k],ids[k+1]);
      if(s.groups)groups.push(s.groups[i/3]);
    }
    for(let k=0;k<ids.length;k++){
      const j=(k+1)%ids.length;
      if(!onPlane(clipped[k])||!onPlane(clipped[j]))continue;
      if(rim.has(ids[j]))throw boundary();
      rim.set(ids[j],ids[k]);
    }
  }
  if(rim.size<3)throw boundary();
  const loop=[...rim.keys()].slice(0,1);
  while(loop.length<=rim.size){
    const n=rim.get(loop.at(-1)!);
    if(n===undefined)throw boundary();
    if(n===loop[0])break;
    loop.push(n);
  }
  if(loop.length!==rim.size)throw boundary();
  const profile=loop.map(i=>point(vertices,i));
  // Triangulate the cap without discarding collinear edge vertices: removing
  // any such vertex from the cap alone would leave the body non-manifold.
  const turn=(a:number,b:number,c:number)=>{
    const p=point(vertices,a);
    return -side*cross(minus(point(vertices,b),p),minus(point(vertices,c),p))[axis];
  };
  const border=[...loop];
  if(border.length>1024)throw Error('Сначала упростите сетку. В контуре больше 1024 точек');
  while(border.length>3){
    const k=border.findIndex((a,k)=>{
      const b=border[(k+1)%border.length],c=border[(k+2)%border.length];
      return turn(a,b,c)>1e-10&&!border.some(i=>i!==a&&i!==b&&i!==c&&
        turn(a,b,i)>=-1e-10&&turn(b,c,i)>=-1e-10&&turn(c,a,i)>=-1e-10);
    });
    if(k<0)throw boundary();
    indices.push(border[k],border[(k+1)%border.length],border[(k+2)%border.length]);
    border.splice((k+1)%border.length,1);
  }
  indices.push(...border);
  if(s.groups){
    // Both halves get a distinct group for the new planar cap. Prefer the
    // same unused number, even when one side retained fewer source groups.
    const used=new Set(s.groups);
    let cap=1;
    while(used.has(cap))cap++;
    while(groups.length<indices.length/3)groups.push(cap);
  }
  const body={vertices,indices,format:s.format,...s.groups&&{groups}};
  checkSource(body);
  return {body,profile};
}

export function meshInset(s:FacetSource,width:number){
  if(!Number.isFinite(width)||width<=0)throw Error('Задайте положительную толщину');
  const points=Array.from({length:s.vertices.length/3},(_,i)=>point(s.vertices,i));
  const links=points.map(()=>[] as V3[]);
  const unsupported=()=>Error('Нужна выпуклая сетка с тремя опорными плоскостями на угол и меньшая толщина');
  if(points.length>1024)throw Error('Сначала упростите сетку до 1024 вершин');
  const planes:{a:V3;n:V3}[]=[];
  for(let i=0;i<s.indices.length;i+=3){
    const row=s.indices.slice(i,i+3);
    const [a,b,c]=row.map(n=>points[n]);
    const n=unit(cross(minus(b,a),minus(c,a)));
    if(points.some(p=>dot(n,minus(p,a))>1e-7))throw unsupported();
    planes.push({a,n});
    for(const id of row)if(!links[id].some(other=>dot(other,n)>1-1e-10))links[id].push(n);
  }
  const vertices:number[]=[];
  for(let i=0;i<points.length;i++){
    const [a,b,c]=links[i];
    if(links[i].length!==3)throw unsupported();
    const d=dot(a,cross(b,c));
    if(Math.abs(d)<1e-8)throw unsupported();
    const p=plus(points[i],times(plus(plus(cross(b,c),cross(c,a)),cross(a,b)),-width/d));
    if(planes.some(plane=>dot(plane.n,minus(p,plane.a))>1e-7-width))throw unsupported();
    vertices.push(...p);
  }
  const inset={...s,vertices};
  checkSource(inset);
  return inset;
}
