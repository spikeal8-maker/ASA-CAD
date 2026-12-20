import type {Collection} from '../contracts/objects';
import {cross,dot,minus,type V3} from '../contracts/spatial';
import type {PreviewGeometry} from './PreviewWorker';
import {booleanFacets,type Facet,type Budget} from './PreviewFacets';

const weld=1e-7;
const crease=Math.cos(25*Math.PI/180);

function display(meshId:string,faces:Facet[],budget:Budget):PreviewGeometry|undefined{
  const points:V3[]=[],ids=new Map<string,number>();
  function index(p:V3){
    const key=Math.round(p[0]/weld)+','+Math.round(p[1]/weld)+','+Math.round(p[2]/weld);
    let id=ids.get(key);
    if(id===undefined){
      id=points.length;
      ids.set(key,id);points.push(p);
    }
    return id;
  }
  const loops=faces.map(({points:p})=>p.map(index).filter((v,i,a)=>v!==a[(i+1)%a.length]));
  const count=points.length;
  const edges:number[]=[],pending=new Map<number,V3>();
  function pair(a:number,b:number,normal:V3){
    const other=pending.get(b*count+a);
    if(other){
      pending.delete(b*count+a);
      if(dot(normal,other)<crease)edges.push(...points[a],...points[b]);
    }else{
      if(pending.has(a*count+b))throw Error('Duplicate directed edge');
      pending.set(a*count+b,normal);
    }
  }
  for(const [i,loop] of loops.entries()){
    if(loop.length<3)continue;
    for(let j=0;j<loop.length;j++)pair(loop[j],loop[(j+1)%loop.length],faces[i].normal);
  }

  // A split on one face may terminate halfway along a neighbouring face.
  // Split that edge too before testing closure or emitting any crease. This
  // keeps the triangulation watertight without drawing fan diagonals.
  const open=[...pending],extra=new Map<number,number[]>();
  pending.clear();
  const ends=[...new Set(open.flatMap(([key])=>[Math.floor(key/count),key%count]))];
  budget.tests-=open.length*ends.length;
  if(budget.tests<0)return;
  for(const [key,normal] of open){
    const a=Math.floor(key/count),b=key%count;
    const u=points[a],v=points[b],d=minus(v,u),length=dot(d,d);
    const cuts:{id:number;t:number}[]=[];
    for(const id of ends){
      if(id===a||id===b)continue;
      const p=points[id],x=p[0]-u[0],y=p[1]-u[1],z=p[2]-u[2];
      const t=(x*d[0]+y*d[1]+z*d[2])/length;
      if(t<=0||t>=1)continue;
      const dx=x-t*d[0],dy=y-t*d[1],dz=z-t*d[2];
      if(dx*dx+dy*dy+dz*dz<=weld*weld)cuts.push({id,t});
    }
    const path=cuts.sort((a,b)=>a.t-b.t).map(c=>c.id);
    if(path.length)extra.set(key,path);
    let last=a;
    for(const id of path){pair(last,id,normal);last=id;}
    pair(last,b,normal);
  }
  if(pending.size)return;

  const positions:number[]=[],normals:number[]=[],indices:number[]=[];
  const origin=points[0];
  let volume=0;
  for(const [i,loop] of loops.entries()){
    if(loop.length<3)continue;
    const {normal}=faces[i],start=positions.length/3;
    const ring=loop.flatMap((id,j)=>[id,...(extra.get(id*count+loop[(j+1)%loop.length])??[])]);
    const fan=ring.length>loop.length;
    const centre:V3=[0,0,0];
    if(fan){
      for(const id of loop)for(let k=0;k<3;k++)centre[k]+=points[id][k]/loop.length;
      positions.push(...centre);normals.push(...normal);
    }
    for(const id of ring){positions.push(...points[id]);normals.push(...normal);}
    const base=fan?centre:points[ring[0]];
    for(let j=fan?0:1;j<ring.length-(fan?0:1);j++){
      const next=(j+1)%ring.length;
      const e=minus(points[ring[j]],base),f=minus(points[ring[next]],base);
      const area=cross(e,f);
      if(dot(normal,area)<=0)continue;
      volume+=dot(minus(base,origin),area);
      indices.push(start,start+j+Number(fan),start+next+Number(fan));
    }
  }
  if(!(volume>0)||!Number.isFinite(volume))return;
  return {meshId,positions:new Float32Array(positions),normals:new Float32Array(normals),
    indices:new Uint32Array(indices),edges:new Float32Array(edges)};
}

export function previewBoolean(item:Collection,budget:Budget):PreviewGeometry|undefined{
  try{
    const faces=booleanFacets(item,budget);
    if(faces?.length)return display(item.id,faces,budget);
  }catch{
    // Unsupported topology and the work limit both use the existing B-Rep path.
    return;
  }
}
