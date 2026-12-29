import type { CadRenderModel } from '../contracts/render';
import type { CadSketchPlaneFrame as Frame, CadPoint3 as V } from '../contracts/sketchWorkplane';
import type { CadPoint2 as P } from '../contracts/sketch';
import type { SketchProjection } from '../contracts/sketchShapes';
import { projectDrawing } from './drawingViews';
import { meshSection } from './meshSection';
import { cross, dist, eps, minus } from './SketchShapeMath';

function localModel(model:CadRenderModel,plane:Frame,index:number):CadRenderModel{
  const {origin,u,v,normal}=plane;
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const bodies=index<0?model.meshes:model.meshes.slice(index,index+1);
  if(!bodies.length)throw Error('Выберите тело');
  if(bodies.reduce((n,m)=>n+m.indices.length,0)>450000)throw Error('Выберите одно тело или уменьшите детализацию');
  const meshes=bodies.map(m=>{
    const p=m.positions,positions=new Float32Array(p.length);
    for(let i=0;i<p.length;i+=3){
      const x=p[i]-origin[0],y=p[i+1]-origin[1],z=p[i+2]-origin[2];
      const axis=(a:V)=>x*a[0]+y*a[1]+z*a[2];
      positions[i]=axis(u); positions[i+1]=axis(v);
      const h=axis(normal);
      positions[i+2]=Math.abs(h)<=1e-5?0:h;
      for(let j=0;j<3;j++){
        min[j]=Math.min(min[j],positions[i+j]);
        max[j]=Math.max(max[j],positions[i+j]);
      }
    }
    return {...m,positions};
  });
  const [minX,minY,minZ]=min,[maxX,maxY,maxZ]=max;
  return {runtimeRevision:model.runtimeRevision,meshes,bounds:{minX,minY,minZ,maxX,maxY,maxZ}};
}

function simplify(path:readonly P[]){
  const points:P[]=[];
  for(const p of path){
    const a=points.at(-2),b=points.at(-1);
    if(b&&dist(b,p)<=eps)continue;
    if(a&&b&&Math.abs(cross(minus(a,b),minus(p,b)))<=eps*dist(a,p))points.pop();
    points.push(p);
  }
  return points;
}

// A sketch is planar. Keep only topological edges wholly within the active
// plane. Duplicate faces share the same edge; diagonals on one face cancel.
function coinciding(model:CadRenderModel){
  const found=new Map<string,P[]>();
  for(const m of model.meshes){
    const {indices,positions:p,faceGroups}=m;
    const groups=faceGroups.length?faceGroups:[{start:0,count:indices.length}];
    for(const {start,count} of groups){
      const border=new Map<string,P[]>();
      for(let i=start;i<start+count;i+=3)for(let j=0;j<3;j++){
        const a=3*indices[i+j],b=3*indices[i+(j+1)%3];
        if(p[a+2]||p[b+2])continue;
        const line:P[]=[[p[a],p[a+1]],[p[b],p[b+1]]];
        if(dist(line[0],line[1])<=eps)continue;
        const key=line.map(point=>point.map(x=>Math.round(x/eps)).join(':')).sort().join('/');
        if(border.has(key))border.delete(key);else border.set(key,line);
      }
      for(const [k,e] of border)found.set(k,e);
    }
  }
  return [...found.values()];
}

// At a given height the radius is convex on every triangle section, so its
// largest value lies on a triangle edge. Include all distinct vertex heights
// to retain the steps of prismatic parts, sampling in between on slopes.
function spun(model:CadRenderModel,swap:boolean){
  const h=swap?0:1,r=swap?1:0;
  let lo=Infinity,hi=-Infinity;
  const heights=new Set<number>();
  for(const {positions:p} of model.meshes)for(let i=h;i<p.length;i+=3){
    lo=Math.min(lo,p[i]);hi=Math.max(hi,p[i]);heights.add(p[i]);
  }
  if(!(hi-lo>eps))throw Error('Нет протяжённости вдоль выбранной оси');
  if(heights.size>192)throw Error('Для силуэта выберите более простое тело');
  for(let i=1;i<64;i++)heights.add(lo+(hi-lo)*i/64);
  const levels=Array.from(heights).sort((a,b)=>a-b);
  if(model.meshes.reduce((n,m)=>n+m.indices.length*levels.length,0)>10000000)
    throw Error('Для силуэта выберите более простое тело');
  const point=(x:number,y:number):P=>swap?[y,x]:[x,y];
  const out:P[]=[];
  for(const y of levels){
    let before=0,after=0;
    for(const {positions:p,indices} of model.meshes){
      for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
        let a=3*indices[i+j],b=3*indices[i+(j+1)%3];
        if(p[a+h]>p[b+h])[a,b]=[b,a];
        const start=p[a+h],end=p[b+h];
        if(y<start||y>end||start===end)continue;
        const t=(y-start)/(end-start);
        const radial=Math.hypot(p[a+r]+t*(p[b+r]-p[a+r]),p[a+2]+t*(p[b+2]-p[a+2]));
        if(t>0)before=Math.max(before,radial);
        if(t<1)after=Math.max(after,radial);
      }
    }
    if(y===lo)out.push(point(0,y));
    if(y>lo)out.push(point(before,y));
    if(y<hi)out.push(point(after,y));
    if(y===hi)out.push(point(0,y));
  }
  return [simplify(out)];
}

export function projectSketch(mode:SketchProjection,body:CadRenderModel,plane:Frame,
  index=-1,option=false):P[][] {
  const model=localModel(body,plane,index);
  const {minX,minY,maxX,maxY}=model.bounds;
  if(mode==='sketch.spun')return spun(model,option);
  if(mode==='sketch.include')return coinciding(model);
  if(mode==='sketch.section'){
    const section=meshSection(model,2,0);
    if(section.open.length)throw Error('В сечении есть разомкнутые участки. Проверьте тело');
    return section.contours.map(simplify);
  }
  return projectDrawing(model,'top',[(minX+maxX)/2,(minY+maxY)/2],0,0)
    .filter(e=>option||e.style!=='dashed').map(e=>simplify(e.points));
}
