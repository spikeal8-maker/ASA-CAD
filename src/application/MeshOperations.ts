import {checkSource,facetBounds,flipNormals,maxFaces,shells,type FacetSource} from '../contracts/importedBody';
import type {Block,Item} from '../contracts/objects';
import {apply,compose,cross,dot,identity,minus,orientation,plus,times,unit,type V3} from '../contracts/spatial';

export const point=(v:number[],i:number)=>v.slice(i*3,i*3+3) as V3;
const normal=([a,b,c]:V3[])=>cross(minus(b,a),minus(c,a));
export function worldFacets(item:Item):FacetSource{
  const p=item.shape,s=p?.source;
  if(!p||!s||s.format==='step')throw Error('Выберите отдельную сетку STL или OBJ');
  const axes=compose(orientation(p),p.deform??identity),b=facetBounds(s.vertices);
  const vertices:number[]=[],indices=[...s.indices];
  for(let i=0;i<s.vertices.length;i+=3){
    vertices.push(...plus([p.x,p.y,item.z!],apply(axes,[
      ((s.vertices[i]-b.minX)/(b.maxX-b.minX)-.5)*p.width*(p.flip?-1:1),
      ((s.vertices[i+1]-b.minY)/(b.maxY-b.minY)-.5)*p.length,
      (s.vertices[i+2]-b.minZ)/(b.maxZ-b.minZ)*p.height,
    ])));
  }
  if(p.flip)for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
  const world={...s,vertices,indices};
  return world.inward?flipNormals(world):world;
}

/** Commit world-space vertices without rescaling them to the old extents. */
export function meshBlock(item:Pick<Item,'id'|'name'|'color'|'note'|'transparent'|'opacity'>,source:FacetSource):Block{
  checkSource(source);
  const b=facetBounds(source.vertices);
  const {id,name,color,opacity,note,transparent}=item;
  return {id,name,color,opacity,note,transparent,z:b.minZ,shape:{
    kind:'imported',angle:0,wall:1,cut:false,source,
    x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,width:b.maxX-b.minX,length:b.maxY-b.minY,height:b.maxZ-b.minZ,
  }};
}

export function subdivide(s:FacetSource):FacetSource{
  if(s.indices.length/3*4>maxFaces)throw Error('Недостаточно места для четырёхкратного разбиения');
  const vertices=[...s.vertices],indices:number[]=[],cache=new Map<number,number>();
  function midpoint(a:number,b:number){
    const key=Math.min(a,b)*maxFaces+Math.max(a,b);
    let id=cache.get(key);
    if(id===undefined){
      id=vertices.length/3;cache.set(key,id);
      vertices.push(...times(plus(point(vertices,a),point(vertices,b)),.5));
    }
    return id;
  }
  for(let i=0;i<s.indices.length;i+=3){
    const [a,b,c]=s.indices.slice(i,i+3);
    const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
    indices.push(a,ab,ca, b,bc,ab, c,ca,bc, ab,bc,ca);
  }
  return {format:s.format,vertices,indices,...s.groups&&{groups:s.groups.flatMap(g=>[g,g,g,g])}};
}

export function faceGroups(s:FacetSource,degrees:number):number[]{
  if(!Number.isFinite(degrees)||degrees<0||degrees>180)throw Error('Введите угол от 0° до 180°');
  const normals:V3[]=[],adjacent:number[][]=[],edge=new Map<number,number>();
  for(let i=0;i<s.indices.length;i+=3){
    const row=s.indices.slice(i,i+3);
    normals.push(unit(normal(row.map(n=>point(s.vertices,n)))));adjacent.push([]);
    for(let k=0;k<3;k++){
      const a=row[k],b=row[(k+1)%3],other=edge.get(b*maxFaces+a);
      if(other!==undefined){adjacent[i/3].push(other);adjacent[other].push(i/3);}
      else edge.set(a*maxFaces+b,i/3);
    }
  }
  const groups:number[]=[],limit=Math.cos(degrees*Math.PI/180)-1e-10;
  let id=0;
  for(let f=0;f<adjacent.length;f++){
    if(groups[f])continue;
    groups[f]=++id;
    const queue=[f];
    for(const i of queue)for(const next of adjacent[i])if(!groups[next]&&dot(normals[i],normals[next])>=limit){
      groups[next]=id;queue.push(next);
    }
  }
  return groups;
}

/** Greedy independent edge collapses with zero displacement from all incident
 * planes. Preserve creases, face direction and the enclosed signed volume. */
export function reducePlanar(s:FacetSource,target:number,limit=maxFaces):FacetSource{
  let indices=s.indices;
  let groups=s.groups;
  const {vertices}=s;
  const volume=shells(s,limit)[0].volume;
  if(!Number.isInteger(target)||target<4||target>=indices.length/3)throw Error('Укажите меньшее количество граней, минимум 4');
  for(let pass=0;pass<32&&indices.length/3>target;pass++){
    const ring=Array.from({length:vertices.length/3},()=>[] as number[][]);
    const rows:number[][]=[];
    const membership=new Map<number[],number>();
    for(let i=0;i<indices.length;i+=3){
      const row=indices.slice(i,i+3);rows.push(row);
      if(groups)membership.set(row,groups[i/3]);
      for(const v of row)ring[v].push(row);
    }
    const replace=new Map<number,number>(),locked=new Set<number>();
    for(let n=0;n<ring.length;n++){
      if(rows.length-2*replace.size<=target)break;
      if(!ring[n].length||ring[n].length>256||locked.has(n))continue;
      const neighbors=new Set(ring[n].flat());
      neighbors.delete(n);
      // Geometry alone cannot detect a user-defined seam on a planar
      // patch. Keep seam junctions and only collapse along straight seams.
      const borders:number[]=[];
      if(groups){
        const adjacent=new Map<number,number>();
        for(const row of ring[n])for(const v of row)if(v!==n){
          const id=membership.get(row)!;
          if(adjacent.has(v)&&adjacent.get(v)!==id)borders.push(v);
          adjacent.set(v,id);
        }
        if(borders.length){
          if(borders.length!==2)continue;
          const p=point(vertices,n);
          if(dot(unit(minus(point(vertices,borders[0]),p)),unit(minus(point(vertices,borders[1]),p)))>-1+1e-13)continue;
        }
      }
      for(const candidate of neighbors){
        if(borders.length&&!borders.includes(candidate))continue;
        if(locked.has(candidate)||ring[candidate].length>256)continue;
        // A collapse may not pinch the mesh or join distant triangles.
        const shared=new Set(ring[candidate].flat().filter(i=>i!==candidate&&neighbors.has(i)));
        if(shared.size!==2)continue;
        if(!ring[n].every(row=>{
          if(row.includes(candidate))return true;
          const before=unit(normal(row.map(i=>point(vertices,i))));
          const after=normal(row.map(i=>point(vertices,i===n?candidate:i)));
          return Math.hypot(...after)>1e-12&&dot(before,unit(after))>=1-1e-13&&
            Math.abs(dot(before,minus(point(vertices,n),point(vertices,candidate))))<1e-9;
        }))continue;
        replace.set(n,candidate);locked.add(n);neighbors.forEach(i=>locked.add(i));break;
      }
    }
    if(!replace.size)break;
    indices=[];
    if(groups)groups=[];
    for(const r of rows){
      const row=r.map(n=>replace.get(n)??n);
      if(new Set(row).size===3){
        indices.push(...row);
        if(groups)groups.push(membership.get(r)!);
      }
    }
  }
  if(indices.length===s.indices.length){
    if(limit>maxFaces)return s;
    throw Error('Больше нет лишних плоских граней. Геометрия сохранена');
  }
  const v:number[]=[],renumber=new Map<number,number>();
  for(const n of new Set(indices)){renumber.set(n,v.length/3);v.push(...point(vertices,n));}
  const out={format:s.format,vertices:v,indices:indices.map(n=>renumber.get(n)!),...groups&&{groups}};
  const parts=shells(out,limit);
  if(parts.length!==1||v.length-indices.length/2!==s.vertices.length-s.indices.length/2||
    Math.abs(parts[0].volume-volume)>Math.max(volume*1e-9,1e-12))throw Error('Изменение нарушило бы форму');
  return out;
}
