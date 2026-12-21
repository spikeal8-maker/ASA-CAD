import {localFacets} from '../contracts/importedBody';
import {detailFacets,facetedCylinder,hasDetails} from '../contracts/ShapeDetails';
import type {Block,Item} from '../contracts/objects';
import {cross,dot,minus,orientation,plus,times,unit,world,type V3} from '../contracts/spatial';

export type Facet={points:V3[];normal:V3;offset:number;size:number};
type Operation='union'|'common'|'cut';
export type Budget={tests:number;fragments:number};
const tolerance=1e-8;

function source({shape:p,z}:Block):Facet[]|undefined{
  if(p.deform||p.wrapRadius||p.independent)return;
  // A revolved bevel is circular. A polygonal cutter can miss a shallow intersection.
  if(p.kind==='cylinder'&&!facetedCylinder(p))return;
  let faces:V3[][];
  if(hasDetails(p)){
    faces=detailFacets(p);
  }else if(p.kind==='box'){
    const w=p.width/2,d=p.length/2;
    const base:V3[]=[[-w,-d,0],[w,-d,0],[w,d,0],[-w,d,0]];
    const top=base.map(([x,y]):V3=>[x,y,p.height]);
    faces=[base.slice().reverse(),top,...base.map((a,i)=>{
      const j=(i+1)%4;
      return [a,base[j],top[j],top[i]];
    })];
  }else if(p.kind==='imported'&&p.source&&p.source.format!=='step'){
    faces=localFacets(p,p.source);
  }else return;
  const frame={origin:[p.x,p.y,z] as V3,axes:orientation(p)};
  return faces.map(face=>{
    const points=face.map(v=>world(frame,v));
    const [a,b,c]=points;
    const area=cross(minus(b,a),minus(c,a));
    const normal=unit(area);
    return {points,normal,offset:dot(normal,a),size:dot(area,area)};
  });
}

function split(face:Facet,plane:Facet,front:Facet[],back:Facet[],inside:boolean,tie:number,budget:Budget){
  const {normal:n,offset:w}=plane;
  const vertices=face.points;
  let pos=false,neg=false;
  for(let i=0;i<vertices.length;i++){
    const d=dot(n,vertices[i])-w;
    if(d>tolerance)pos=true;
    if(d< -tolerance)neg=true;
  }
  if(!pos&&!neg){
    // A shared patch belongs to only one operand. The cutter's coincident
    // surface is never drawn over the wall of the base body.
    const retain=(dot(n,face.normal)>0?1:-1)===tie;
    (retain===inside?back:front).push(face);
  }else if(!pos)back.push(face);
  else if(!neg)front.push(face);
  else{
    if(--budget.fragments<0)throw Error('Preview fragment limit');
    const a:V3[]=[],b:V3[]=[];
    for(let i=0;i<vertices.length;i++){
      const u=vertices[i],v=vertices[(i+1)%vertices.length];
      const x=dot(n,u)-w,y=dot(n,v)-w;
      if(x>=-tolerance)a.push(u);
      if(x<=tolerance)b.push(u);
      if(x>tolerance&&y< -tolerance||x< -tolerance&&y>tolerance){
        const intersection=plus(u,times(minus(v,u),x/(x-y)));
        a.push(intersection);b.push(intersection);
      }
    }
    front.push({...face,points:a});
    back.push({...face,points:b});
  }
}

type Cell={lo:V3;hi:V3;plane:Facet;left?:Cell;right?:Cell};
type Branch=Cell|undefined;

function cat(a:Branch,b:Branch):Branch{
  if(!a||!b)return a??b;
  const lo:V3=[0,0,0],hi:V3=[0,0,0];
  for(let i=0;i<3;i++){
    lo[i]=Math.min(a.lo[i],b.lo[i]);hi[i]=Math.max(a.hi[i],b.hi[i]);
  }
  return {lo,hi,plane:a.plane.size>=b.plane.size?a.plane:b.plane,left:a,right:b};
}

function tree(faces:Facet[]):Cell{
  const lo:V3=[Infinity,Infinity,Infinity],hi:V3=[-Infinity,-Infinity,-Infinity];
  for(const face of faces)for(const p of face.points)for(let j=0;j<3;j++){
    lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j]);
  }
  if(faces.length===1)return {lo,hi,plane:faces[0]};
  let axis=0;
  for(let j=1;j<3;j++)if(hi[j]-lo[j]>hi[axis]-lo[axis])axis=j;
  const mid=faces.length>>1;
  faces.sort((a,b)=>a.points[0][axis]-b.points[0][axis]);
  return cat(tree(faces.slice(0,mid)),tree(faces.slice(mid)))!;
}

// Retain whole subtrees on either side. A curved cutter can have thousands
// of distinct planes; re-testing every triangle for each one is quadratic.
function partition(cell:Cell,plane:Facet,budget:Budget):[Branch,Branch]{
  if(--budget.tests<0)throw Error('Preview plane limit');
  const {lo,hi,left,right}=cell;
  const n=plane.normal;
  let min=-plane.offset,max=min;
  for(let i=0;i<3;i++){
    min+=n[i]*(n[i]>0?lo[i]:hi[i]);max+=n[i]*(n[i]>0?hi[i]:lo[i]);
  }
  if(max< -tolerance)return [undefined,cell];
  if(min>tolerance)return [cell,undefined];
  if(left&&right){
    const [a,b]=partition(left,plane,budget);
    const [c,d]=partition(right,plane,budget);
    if(a===left&&c===right)return [cell,undefined];
    if(b===left&&d===right)return [undefined,cell];
    return [cat(a,c),cat(b,d)];
  }
  const face=cell.plane;
  if(face===plane)return [undefined,undefined];
  let pos=false,neg=false;
  for(const p of face.points){
    const d=dot(n,p)-plane.offset;
    if(d>tolerance)pos=true;
    if(d< -tolerance)neg=true;
  }
  if(!pos&&!neg)return [undefined,undefined];
  if(!pos)return [undefined,cell];
  if(!neg)return [cell,undefined];
  const front:Facet[]=[],back:Facet[]=[];
  split(face,plane,front,back,false,0,budget);
  return [tree(front),tree(back)];
}

/** Partition only the parts of the solid that can still classify a subject
 * face. In particular, never construct or clone a deep tree for a rounded mesh. */
function clip(subject:Facet[],solid:Facet[],inside:boolean,tie:number,budget:Budget){
  const result:Facet[]=[];
  const pending=[{subject,solid:tree(solid.slice())}];
  while(pending.length){
    const {subject:patches,solid:bounds}=pending.pop()!;
    budget.tests-=patches.length;
    if(budget.tests<0)throw Error('Preview plane limit');
    const plane=bounds.plane,front:Facet[]=[],back:Facet[]=[];
    for(const face of patches)split(face,plane,front,back,inside,tie,budget);
    const [outer,inner]=partition(bounds,plane,budget);
    if(front.length){
      if(outer)pending.push({subject:front,solid:outer});
      else if(!inside)for(const face of front)result.push(face);
    }
    if(back.length){
      if(inner)pending.push({subject:back,solid:inner});
      else if(inside)for(const face of back)result.push(face);
    }
  }
  return result;
}

function combine(a:Facet[],b:Facet[],op:Operation,budget:Budget){
  const keepA=clip(a,b,op==='common',op==='cut'?-1:1,budget);
  const keepB=clip(b,a,op!=='union',0,budget);
  if(op!=='cut')return keepA.concat(keepB);
  return keepA.concat(keepB.map(({points,normal,offset,size})=>({
    points:points.slice().reverse(),normal:times(normal,-1),offset:-offset,size
  })));
}

function flattened(nodes:Item[]):Item[]{
  return nodes.flatMap(item=>item.children&&item.mode==='group'?flattened(item.children):[item]);
}

export function booleanFacets(item:Item,budget:Budget):Facet[]|undefined{
  if(!item.children)return source(item);
  if(item.mode==='group')return;
  const children=flattened(item.children);
  const bodies=children.filter(o=>!o.shape?.cut),tools=children.filter(o=>o.shape?.cut);
  if(!bodies.length)return;
  let faces=booleanFacets(bodies[0],budget);
  for(const child of [...bodies.slice(1),...tools]){
    if(!faces?.length)return;
    const cutter=booleanFacets(child,budget);
    if(!cutter?.length)return;
    faces=combine(faces,cutter,child.shape?.cut?'cut':item.mode,budget);
  }
  return faces;
}
