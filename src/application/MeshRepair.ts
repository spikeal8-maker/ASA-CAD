import {cross,minus,type V3} from '../contracts/spatial';

/** Optional cleanup before the usual strict shell checks. Don't guess at
 * non-manifold edges, ambiguous boundaries or missing complex surfaces. */
export function repairFacets(vertices:number[],indices:number[]){
  const point=(i:number)=>vertices.slice(i*3,i*3+3) as V3;
  const faces:number[][]=[],seen=new Set<string>();
  const edges=new Map<string,{face:number;forward:boolean}[]>();
  for(let i=0;i<indices.length;i+=3){
    const row=indices.slice(i,i+3),key=[...row].sort((a,b)=>a-b).join('/');
    const [a,b,c]=row.map(point);
    if(seen.has(key)||Math.hypot(...cross(minus(b,a),minus(c,a)))<1e-12)continue;
    seen.add(key);
    const face=faces.length;faces.push(row);
    for(let k=0;k<3;k++){
      const u=row[k],w=row[(k+1)%3],edge=Math.min(u,w)+'/'+Math.max(u,w);
      const uses=edges.get(edge)??[];
      uses.push({face,forward:u<w});edges.set(edge,uses);
      if(uses.length>2)throw Error('Разветвлённое ребро. Разделите сетку перед исправлением');
    }
  }
  const adjacent=faces.map(()=>[] as [number,boolean][]);
  for(const [a,b] of edges.values())if(b){
    adjacent[a.face].push([b.face,a.forward===b.forward]);
    adjacent[b.face].push([a.face,a.forward===b.forward]);
  }
  const flips=new Map<number,boolean>();
  for(let f=0;f<faces.length;f++){
    if(flips.has(f))continue;
    flips.set(f,false);
    const queue=[f];
    for(const i of queue)for(const [next,reverse] of adjacent[i]){
      const flip=flips.get(i) !== reverse;
      if(!flips.has(next)){flips.set(next,flip);queue.push(next);}
      else if(flips.get(next)!==flip)throw Error('Поверхность не ориентируется');
    }
  }
  const boundary=new Map<number,number>();
  for(const [key,[a,b]] of edges)if(!b){
    let [u,w]=key.split('/').map(Number);
    if(a.forward===flips.get(a.face))[u,w]=[w,u];
    if(boundary.has(u))throw Error('Граница разрыва неоднозначна');
    boundary.set(u,w);
  }
  const output=faces.map((row,i)=>flips.get(i)?row.reverse():row);
  for(const [a,b] of boundary){
    const c=boundary.get(b);
    if(c===undefined||boundary.get(c)!==a)throw Error('Автоматическое заполнение доступно для треугольных разрывов');
    output.push([a,c,b]);boundary.delete(a);boundary.delete(b);boundary.delete(c);
  }
  const renumber=new Map<number,number>(),points:number[]=[];
  indices.length=0;
  for(const row of output)for(const n of row){
    if(!renumber.has(n)){renumber.set(n,renumber.size);points.push(...point(n));}
    indices.push(renumber.get(n)!);
  }
  vertices.length=0;
  for(const x of points)vertices.push(x);
}
