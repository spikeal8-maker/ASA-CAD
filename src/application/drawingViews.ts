import type { CadLengthUnit } from '../contracts/document';
import { meshSection } from './meshSection';
import type { CadRenderModel } from '../contracts/render';
import { distance, type DraftGeometry, type Point } from '../contracts/drafting';

export type ViewPlane='front'|'top'|'left'|'iso'|'section';
type XYZ=readonly [number,number,number];
const key=(p:readonly number[])=>p.map(x=>Math.round(x*1e5)).join(',');
const edgeKey=(p:readonly number[],q:readonly number[])=>[key(p),key(q)].sort().join('/');
const project=(v:XYZ,plane:ViewPlane):Point=>{
  const [x,y,z]=v;
  if(plane==='front')return [x,z];
  // Looking along +X with +Z up places negative Y on the right of the sheet.
  if(plane==='left')return [-y,z];
  if(plane==='iso')return [(x-y)*Math.sqrt(.75),z-(x+y)*.5];
  return [x,y];
};

/** Static model-space geometry. Suppress tessellation diagonals but retain face boundaries and silhouettes. */
function segments(model:CadRenderModel,plane:ViewPlane) {
  const edges=new Map<string,[Point,Point]>();
  function add(p:XYZ,q:XYZ) {
    const a=project(p,plane),b=project(q,plane);
    if(distance(a,b)>1e-4)edges.set(edgeKey(a,b),[a,b]);
  }
  for(const mesh of model.meshes) {
    const {indices,positions,faceGroups}=mesh;
    const xyz=(index:number):XYZ=>{
      const i=indices[index]*3;return [positions[i],positions[i+1],positions[i+2]];
    };
    const seen=new Map<string,{face:number;sign:number;a:XYZ;b:XYZ}>();
    let group=0;
    for(let i=0;i<indices.length;i+=3) {
      const t=[xyz(i),xyz(i+1),xyz(i+2)];
      while(group+1<faceGroups.length && faceGroups[group+1].start<=i)group++;
      const face=faceGroups[group]?.faceIndex??0;
      const [a,b,c]=t.map(p=>project(p,plane));
      const cross=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
      const sign=Math.abs(cross)<1e-8?0:Math.sign(cross);
      for(let j=0;j<3;j++) {
        const p=t[j],q=t[(j+1)%3], k=edgeKey(p,q), prior=seen.get(k);
        if(!prior)seen.set(k,{face,sign,a:p,b:q});
        else{
          if(prior.face!==face||prior.sign!==sign)add(p,q);
          seen.delete(k);
        }
      }
    }
    for(const entry of seen.values())add(entry.a,entry.b);
  }
  return [...edges.values()];
}

/** Join only unambiguous consecutive segments. Suppress points inside straight portions of sections. */
function chains(edges:[Point,Point][]) {
  const neighbors=new Map<string,number[]>(),used=new Set<number>();
  edges.forEach((pair,i)=>pair.forEach(p=>{
    const ids=neighbors.get(key(p))??[];ids.push(i);neighbors.set(key(p),ids);
  }));
  function trace(points:Point[]) {
    while(true) {
      const q=points.at(-1)!, ids=neighbors.get(key(q))!;
      if(ids.length!==2)return;
      const i=ids.find(id=>!used.has(id));
      if(i===undefined)return;
      const [a,b]=edges[i],next=key(q)===key(a)?b:a,prev=points.at(-2)!;
      used.add(i);
      if(Math.abs(distance(prev,q)+distance(q,next)-distance(prev,next))<1e-7)points.pop();
      points.push(next);
    }
  }
  const lines:Point[][]=[];
  edges.forEach(([a,b],i)=>{
    if(used.has(i))return;
    used.add(i);const points=[a,b];trace(points);points.reverse();trace(points);lines.push(points);
  });
  return lines;
}
export const mmPerUnit:Readonly<Record<CadLengthUnit,number>> = {mm:1,cm:10,m:1000,inch:25.4};

/** Source mesh in part units. Placement, section level, gap and result in drawing millimetres. */
export function projectDrawing(model:CadRenderModel,view:ViewPlane|'standard',origin:Point,level:number,space:number,units:CadLengthUnit='mm'):DraftGeometry[] {
  const mm=mmPerUnit[units];
  const {minX,minY,minZ,maxX,maxY,maxZ}=model.bounds;
  const w=(maxX-minX)*mm,h=(maxZ-minZ)*mm,depth=(maxY-minY)*mm;
  if(view==='section' && (level<=minZ*mm||level>=maxZ*mm))throw Error('Для сечения укажите Z между '+(minZ*mm).toFixed(2)+' и '+(maxZ*mm).toFixed(2)+' мм');
  function make(plane:ViewPlane,[x,y]:Point):DraftGeometry[] {
    const lines=plane==='section'?meshSection(model,2,level/mm).contours:chains(segments(model,plane));
    const [ox,oy]=project([(minX+maxX)/2,(minY+maxY)/2,(minZ+maxZ)/2],plane);
    return lines.map(line=>({type:line.length===2?'line':'polyline',style:'main',
      points:line.map(p=>[(p[0]-ox)*mm+x,(p[1]-oy)*mm+y])}));
  }
  const [x,y]=origin;
  const result=view==='standard'?[...make('front',origin),...make('top',[x,y-(depth+h)/2-space]),
    ...make('left',[x+(w+depth)/2+space,y])]:make(view,origin);
  if(!result.length)throw Error('На выбранной плоскости нет контура');
  if(result.length>500||result.reduce((total,e)=>total+e.points.length,0)>16000)throw Error('Выберите один вид или более простую деталь');
  return result;
}
