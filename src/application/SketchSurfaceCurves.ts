import type { CadRenderModel, RevolvedFace } from '../contracts/render';
import type { CadSketchEntity as Entity, CadPoint2 as P } from '../contracts/sketch';
import { planeFramePoint, sketchPlaneFrame, type CadSketchPlaneFrame as Frame } from '../contracts/sketchWorkplane';
import { add, cross, dot, length, mix, scale, sub, unit, type V } from '../contracts/construction/geometry';
import { polar,tau } from './SketchShapeMath';

import type { SurfaceMode } from '../contracts/sketchShapes';

type Triangle=[V,V,V];
type Segment=[V,V];
export type Face={revolution?:RevolvedFace;side?:1|-1;mesh:string;title:string;triangles:Triangle[];frame:Frame;flat:boolean};
const tol=1e-6;
const pointKey=(p:V)=>p.map(n=>Math.round(n/tol)).join('/');
export const onSketch=(p:V,{origin,u,v}:Frame):P=>[dot(sub(p,origin),u),dot(sub(p,origin),v)];

export function facesOf(body:CadRenderModel){
  if(body.meshes.reduce((sum,m)=>sum+m.indices.length,0)>300000)
    throw Error('Для кривой поверхности упростите тело');
  const faces:Face[]=[];
  for(const [index,m] of body.meshes.entries()){
    const {indices,positions:p}=m;
    const at=(i:number):V=>[p[3*indices[i]],p[3*indices[i]+1],p[3*indices[i]+2]];
    const groups=m.faceGroups.length?m.faceGroups:[{start:0,count:indices.length,faceIndex:0}];
    for(const {start,count,faceIndex,revolution} of groups){
      const triangles:Triangle[]=[];
      let frame:Frame|undefined,flat=true;
      for(let i=start;i<start+count;i+=3){
        const a=at(i),b=at(i+1),c=at(i+2),n=cross(sub(b,a),sub(c,a));
        if(length(n)<1e-10)continue;
        if(!frame)frame=sketchPlaneFrame(n,a);
        if(Math.abs(dot(unit(n),frame.normal))<1-1e-8||Math.abs(dot(sub(a,frame.origin),frame.normal))>tol)flat=false;
        triangles.push([a,b,c]);
      }
      if(!frame)continue;
      const normal=frame.normal.map(x=>+x.toFixed(2)).join(' ');
      const side=revolution?(dot(frame.normal,sub(triangles[0][0],mix(revolution.center,revolution.top,.5)))>0?1:-1):undefined;
      const label=revolution?(Math.abs(revolution.radii[0]-revolution.radii[1])<tol?'цилиндр':'конус')+
        (side===1?' · снаружи':' · внутри'):'сетка';
      faces.push({triangles,frame,flat,revolution,side,mesh:m.meshId,title:(index+1)+' · '+(faceIndex+1)+(flat?' · N '+normal:' · '+label)});
    }
  }
  if(!faces.length)throw Error('В модели нет граней');
  return faces;
}

function section(tri:Triangle,origin:V,n:V):Segment|undefined{
  const side=tri.map(v=>dot(sub(v,origin),n));
  if(side.every(x=>Math.abs(x)<tol))return;
  const hits:V[]=[];
  for(let i=0;i<3;i++){
    const j=(i+1)%3,a=side[i],b=side[j];
    if(Math.abs(a)<tol)hits.push(tri[i]);
    else if(Math.abs(b)>=tol&&a*b<0)hits.push(mix(tri[i],tri[j],a/(a-b)));
  }
  if(hits.length===2&&length(sub(hits[0],hits[1]))>tol)return [hits[0],hits[1]];
}

function chains(parts:Segment[]){
  const points=new Map<string,V>();
  const adj=new Map<string,Set<string>>();
  const link=(p:V,q:V)=>{
    const a=pointKey(p),b=pointKey(q);
    if(a===b)return;
    points.set(a,p);
    if(!adj.has(a))adj.set(a,new Set());
    adj.get(a)!.add(b);
  };
  for(const [a,b] of parts){link(a,b);link(b,a);}
  const paths:V[][]=[];
  const walk=(start:string)=>{
    const path=[points.get(start)!];
    let x=start;
    do{
      const y=adj.get(x)!.values().next().value;
      if(y===undefined)break;
      adj.get(x)!.delete(y);adj.get(y)!.delete(x);
      const q=points.get(y)!,a=path.at(-2),b=path.at(-1)!;
      if(a&&Math.abs(length(sub(b,a))+length(sub(q,b))-length(sub(q,a)))<1e-9)path.pop();
      path.push(q);x=y;
    }while(x!==start&&adj.get(x)?.size===1);
    if(path.length>1)paths.push(path);
  };
  for(const [k,v] of adj)if(v.size===1)walk(k);
  for(const [k,v] of adj)while(v.size)walk(k);
  return paths;
}

function isoCurve(face:Face,t:number,v:boolean){
  if(!face.flat)throw Error('Параметры U и V доступны для плоских граней');
  if(!(t>0&&t<1))throw Error('Задайте положение между 0 и 100 %');
  const n=v?face.frame.u:face.frame.v;
  let lo=Infinity,hi=-Infinity;
  for(const tri of face.triangles)for(const p of tri){
    const value=dot(n,p);
    lo=Math.min(lo,value);hi=Math.max(hi,value);
  }
  const origin=scale(n,lo+t*(hi-lo));
  return face.triangles.flatMap(tri=>{
    const cut=section(tri,origin,n);
    return cut?[cut]:[];
  });
}

export function sampleEntity(entity:Entity){
  let path:P[];
  if(entity.type==='line')path=[entity.data.from,entity.data.to];
  else{
    const {center}=entity.data;
    const r=entity.type==='circle'?entity.data.diameter/2:entity.data.radius;
    const a=entity.type==='circle'?0:entity.data.startAngle;
    const b=entity.type==='circle'?tau:entity.data.endAngle;
    path=Array.from({length:65},(_,i)=>polar(center,r,a+(b-a)*i/64));
  }
  return path;
}

function sweep(face:Face,frame:Frame,entity:Entity,project:boolean){
  const path=sampleEntity(entity);
  if(path.length*face.triangles.length>1200000)throw Error('Выберите грань с меньшей детализацией');
  const parts:Segment[]=[];
  for(let i=1;i<path.length;i++){
    const p=planeFramePoint(frame,path[i-1]),q=planeFramePoint(frame,path[i]);
    const d=sub(q,p),u=unit(d),n=unit(cross(u,frame.normal));
    for(const tri of face.triangles){
      const hit=section(tri,p,n);
      if(!hit)continue;
      const [a,b]=hit;
      const x=dot(sub(a,p),u),y=dot(sub(b,p),u);
      // A face parallel to the projection direction only intersects a
      // swept sketch; it is not a single-valued directional projection.
      if(Math.abs(y-x)<=tol){
        if(!project&&x>=-tol&&x<=length(d)+tol)parts.push(hit);
        continue;
      }
      const s=-x/(y-x),t=(length(d)-x)/(y-x);
      const start=Math.max(0,Math.min(s,t)),end=Math.min(1,Math.max(s,t));
      if(end>start+1e-10)parts.push([mix(a,b,start),mix(a,b,end)]);
    }
  }
  return parts;
}

/** All saved vertices are world coordinates. Mesh indices are transient.
 * A branch is chosen explicitly; disjoint paths are never bridged. */
export function surfacePaths(mode:SurfaceMode,faces:Face[],frame:Frame,
  entity:Entity|undefined,ratio=.5,v=false){
  if(!faces.length)throw Error('Выберите грань');
  if(mode!=='sketch.isoCurve'&&!entity)throw Error('Укажите кривую эскиза');
  if(mode==='sketch.isoCurve'&&faces.length===1&&faces[0].revolution){
    if(!(ratio>0&&ratio<1))throw Error('Задайте положение между 0 и 100 %');
    const {center,top,u,v:axis,radii,angle}=faces[0].revolution;
    const at=(t:number,h:number)=>{
      const r=radii[0]*(1-h)+radii[1]*h;
      const d=add(scale(u,r*Math.cos(t*angle)),scale(axis,r*Math.sin(t*angle)));
      return add(mix(center,top,h),d);
    };
    if(!v)return [[at(ratio,0),at(ratio,1)]];
    const count=Math.max(2,Math.ceil(96*angle/tau));
    return [Array.from({length:count+1},(_,i)=>at(i/count,ratio))];
  }
  const pieces=faces.flatMap(face=>mode==='sketch.isoCurve'
    ?isoCurve(face,ratio,v):sweep(face,frame,entity!,mode==='sketch.projectSurface'));
  if(pieces.length>30000)throw Error('Выберите одну грань');
  const result=chains(pieces);
  if(!result.length)throw Error('Нет пересечения. Выберите другую грань или кривую');
  return result;
}
