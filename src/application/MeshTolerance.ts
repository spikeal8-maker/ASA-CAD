import {checkSource,maxFaces,type FacetSource} from '../contracts/importedBody';
import {cross,dot,minus,plus,times,type V3} from '../contracts/spatial';
import {point,reducePlanar} from './MeshOperations';

type Face={indices:number[];group?:number};
const length=(a:V3,b:V3)=>Math.hypot(...minus(a,b));
const normal=([a,b,c]:V3[])=>cross(minus(b,a),minus(c,a));

/** Collapse a set of disjoint vertex stars in each pass. Each original
 * triangle maps affinely onto a surviving triangle or edge. Bounding each
 * original vertex displacement therefore bounds the entire surface, even
 * after repeated collapses. The bound is deliberately conservative. */
export function simplifyMesh(s:FacetSource,target:number,tolerance=0,limit=maxFaces){
  if(tolerance===0)return reducePlanar(s,target,limit);
  if(!Number.isFinite(tolerance)||tolerance<0)throw Error('Проверьте допуск');
  if(!Number.isInteger(target)||target<4||target>=s.indices.length/3)throw Error('Укажите меньшую цель, минимум 4');
  checkSource(s,limit);
  const original=Array.from({length:s.vertices.length/3},(_,i)=>point(s.vertices,i));
  const vertices=[...original],members=vertices.map((_,i)=>[i]);
  let faces:Face[]=Array.from({length:s.indices.length/3},(_,i)=>({
    indices:s.indices.slice(3*i,3*i+3),group:s.groups?.[i],
  }));
  for(let pass=0;pass<32&&faces.length>target;pass++){
    const ring=vertices.map(()=>[] as Face[]);
    const edges:{a:number;b:number;length:number}[]=[];
    for(const f of faces)for(let k=0;k<3;k++){
      const a=f.indices[k],b=f.indices[(k+1)%3];
      ring[a].push(f);
      if(a<b){
        const d=length(vertices[a],vertices[b]);
        if(d<=2*tolerance)edges.push({a,b,length:d});
      }
    }
    const blocked=new Set<number>(),removed=new Set<Face>();
    for(const {a,b} of edges.sort((a,b)=>a.length-b.length)){
      if(faces.length-removed.size<=target)break;
      if(blocked.has(a)||blocked.has(b)||ring[a].length>128||ring[b].length>128)continue;
      const star=new Set([...ring[a],...ring[b]]);
      if(s.groups&&new Set([...star].map(f=>f.group)).size!==1)continue;
      const lost=ring[a].filter(f=>f.indices.includes(b));
      const neighbors=new Set(ring[a].flatMap(f=>f.indices));
      const common=new Set(ring[b].flatMap(f=>f.indices).filter(i=>neighbors.has(i)&&i!==a&&i!==b));
      if(lost.length!==2||common.size!==2)continue;
      const p=times(plus(vertices[a],vertices[b]),.5);
      if(![...members[a],...members[b]].every(i=>length(original[i],p)<=tolerance))continue;
      const used=new Set<string>();
      const ok=[...star].every(f=>{
        if(lost.includes(f))return true;
        const key=f.indices.map(i=>i===b?a:i).sort((x,y)=>x-y).join(',');
        if(used.has(key))return false;
        used.add(key);
        const before=normal(f.indices.map(i=>vertices[i]));
        const after=normal(f.indices.map(i=>i===a||i===b?p:vertices[i]));
        const area=Math.hypot(...after);
        return area>1e-12&&dot(before,after)>.75*Math.hypot(...before)*area;
      });
      if(!ok)continue;
      for(const f of star)for(const id of f.indices)blocked.add(id);
      for(const f of ring[b])f.indices=f.indices.map(i=>i===b?a:i);
      lost.forEach(f=>removed.add(f));
      vertices[a]=p;
      members[a].push(...members[b]);
    }
    if(!removed.size)break;
    faces=faces.filter(f=>!removed.has(f));
  }
  if(faces.length===s.indices.length/3){
    if(limit>maxFaces)return s;
    throw Error('Нет допустимых рёбер. Увеличьте допуск или проверьте границы групп.');
  }
  const ids=new Map<number,number>(),coords:number[]=[];
  const indices=faces.flatMap(f=>f.indices.map(i=>{
    if(!ids.has(i)){ids.set(i,ids.size);coords.push(...vertices[i]);}
    return ids.get(i)!;
  }));
  const result={...s,vertices:coords,indices,...(s.groups&&{groups:faces.map(f=>f.group!)})};
  checkSource(result,limit);
  if(2*(vertices.length-ids.size)!==s.indices.length/3-faces.length)
    throw Error('Упрощение изменило бы топологию сетки');
  return result;
}
