import type { CadDocument } from './document';
import type { Primitive } from './primitive';
import type { CadRenderBounds } from './render';
import { cross, dot, minus, type V3 } from './spatial';

/** Source coordinates and connectivity, independent of the viewport tessellation.
 * Each mesh body represents one oriented shell. STEP retains its original B-Rep file. */
export type FacetSource = {format:'stl'|'obj'; vertices:number[]; indices:number[]; groups?:number[]; inward?:true};
/** Keep actual face winding in the file. The solid modeler always consumes
 * the outward orientation; mesh exchange preserves the chosen normals. */
export function flipNormals(source:FacetSource):FacetSource{
  const {inward,...rest}=source;
  const indices=[...source.indices];
  for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
  return {...rest,indices,...!inward&&{inward:true}};
}
export type StepSource = {format:'step';text:string;shell?:import('./construction/bodyShell').ShellOrigin};
export type BodySource = FacetSource | StepSource;
export const maxFaces = 16384;
export const maxStepBytes = 4 * 1024 * 1024;
export interface StepExchange {
  inspectStep(source:StepSource):Promise<CadRenderBounds>;
  exportStep(doc:Readonly<CadDocument>,ids:string[]):Uint8Array;
}

export function facetBounds(vertices:number[]):CadRenderBounds {
  let [minX,minY,minZ]=vertices;
  let maxX=minX,maxY=minY,maxZ=minZ;
  for(let i=3;i<vertices.length;i+=3){
    minX=Math.min(minX,vertices[i]);maxX=Math.max(maxX,vertices[i]);
    minY=Math.min(minY,vertices[i+1]);maxY=Math.max(maxY,vertices[i+1]);
    minZ=Math.min(minZ,vertices[i+2]);maxZ=Math.max(maxZ,vertices[i+2]);
  }
  return {minX,minY,minZ,maxX,maxY,maxZ};
}

export function checkStep(source:StepSource) {
  const s=source.text;
  if(typeof s!=='string'||s.length>maxStepBytes||!s.startsWith('ISO-10303-21;')||
    !s.endsWith('END-ISO-10303-21;')||s.includes('\0')||new TextEncoder().encode(s).length>maxStepBytes)
    throw Error('Ожидается полный текст STEP до '+maxStepBytes/1048576+' МиБ');
}

/** Trace paired half-edges, rejecting boundaries, non-manifold edges and
 * inconsistent winding. The caller validates the intended orientation. */
export function shells(source:FacetSource,limit=maxFaces) {
  const {vertices:v,indices:t}=source;
  if(!Array.isArray(v)||!Array.isArray(t)||[v,t].some(a=>a.length<12||a.length%3||a.length>limit*3)
    ||v.some(n=>!Number.isFinite(n)||Math.abs(n)>100000)||t.some(i=>!Number.isInteger(i)||i<0||i>=v.length/3))
    throw Error('Проверьте координаты, индексы и количество треугольников');
  const used=new Set(t);
  if(source.groups!==undefined&&(!Array.isArray(source.groups)||source.groups.length!==t.length/3||
    source.groups.some(n=>!Number.isInteger(n)||n<1||n>maxFaces)))throw Error('Проверьте группы граней сетки');
  if(used.size!==v.length/3)throw Error('Найдены вершины без граней');
  const edges=new Map<number,number>();
  const neighbors:number[][]=[];
  const point=(i:number):V3=>[v[3*i],v[3*i+1],v[3*i+2]];
  const signedVolumes:number[]=[];
  const origin=point(t[0]);
  for(let i=0;i<t.length;i+=3){
    const face=i/3;
    neighbors.push([]);
    const [a,b,c]=[point(t[i]),point(t[i+1]),point(t[i+2])];
    const normal=cross(minus(b,a),minus(c,a));
    if(Math.hypot(...normal)<1e-12)throw Error('Найдена вырожденная грань');
    signedVolumes.push(dot(minus(a,origin),normal)/6);
    for(let j=0;j<3;j++){
      const u=t[i+j],w=t[i+(j+1)%3],n=v.length/3;
      if(edges.has(u*n+w))throw Error('Повтор ребра или несогласованное направление граней');
      edges.set(u*n+w,face);
      const other=edges.get(w*n+u);
      if(other!==undefined){neighbors[face].push(other);neighbors[other].push(face);}
    }
  }
  if(neighbors.some(f=>f.length!==3))throw Error('Сетка не замкнута. Исправьте разрывы перед импортом.');
  const seen=new Set<number>();
  const result:{faces:number[];volume:number}[]=[];
  for(let start=0;start<neighbors.length;start++){
    if(seen.has(start))continue;
    const faces=[start];
    seen.add(start);
    let volume=0;
    for(const f of faces){
      volume+=signedVolumes[f];
      for(const i of neighbors[f])if(!seen.has(i)){seen.add(i);faces.push(i);}
    }
    if(Math.abs(volume)<1e-10)throw Error('У оболочки нет объёма');
    result.push({faces,volume});
  }
  return result;
}

export function checkSource(source?:BodySource,limit=maxFaces) {
  if(source?.format==='step')return checkStep(source);
  if(source?.format!=='stl'&&source?.format!=='obj')throw Error('Неизвестный источник 3D-модели');
  const parts=shells(source,limit);
  if(parts.length!==1||source.inward!==undefined&&source.inward!==true||
    parts[0].volume*(source.inward?-1:1)<=0)throw Error('Проверьте ориентацию и целостность оболочки');
}

/** Same local axes as any other independent ASA body, origin at bottom centre. */
export function localFacets(p:Primitive,source:FacetSource):V3[][] {
  const {vertices:v,indices:t}=source;
  const b=facetBounds(v), points:V3[]=[],faces:V3[][]=[];
  for(let i=0;i<v.length;i+=3)points.push([
    ((v[i]-b.minX)/(b.maxX-b.minX)-.5)*p.width*(p.flip?-1:1),
    ((v[i+1]-b.minY)/(b.maxY-b.minY)-.5)*p.length,
    (v[i+2]-b.minZ)/(b.maxZ-b.minZ)*p.height,
  ]);
  for(let i=0;i<t.length;i+=3){
    const face=[points[t[i]],points[t[i+1]],points[t[i+2]]];
    faces.push(!!p.flip!==!!source.inward?face.reverse():face);
  }
  return faces;
}
