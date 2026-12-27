import type { CadLengthUnit } from '../contracts/document';
import { meshSection } from './meshSection';
import type { CadRenderModel } from '../contracts/render';
import { distance, type DraftGeometry, type Point } from '../contracts/drafting';

import { legacySegments } from './legacyViewSegments';
import { side, visibleEdges, type Edge, type Facet, type Projected } from './edgeVisibility';

export type ViewPlane='front'|'top'|'left'|'iso'|'section';
type XYZ=readonly [number,number,number];
const key=(p:readonly number[])=>p.map(x=>Math.round(x*1e5)).join(',');
const project=([x,y,z]:XYZ,plane:ViewPlane):Projected=>{
  if(plane==='front')return [x,z,-y];
  // Looking along +X with +Z up places negative Y on the right of the sheet.
  if(plane==='left')return [-y,z,-x];
  if(plane==='iso')return [(x-y)*Math.sqrt(.75),z-(x+y)*.5,(x+y+z)/Math.SQRT2];
  return [x,y,z];
};

function normal(a:Projected,b:Projected,c:Projected):XYZ|undefined {
  const x=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]);
  const y=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
  const z=side(a,b,c),length=Math.hypot(x,y,z);
  if(length>1e-14)return [x/length,y/length,z/length];
}

/** Weld vertices only within each mesh. Preserve seams between separate
 * bodies, and test the resulting edges against material in every body. */
function segments(model:CadRenderModel,plane:ViewPlane) {
  const edges:Edge[]=[],faces:Facet[]=[];
  if(model.meshes.reduce((n,m)=>n+m.indices.length/3,0)>150_000)
    throw Error('Слишком много граней для проекции. Уменьшите детализацию модели.');
  for(const {indices,positions,faceGroups} of model.meshes) {
    const ids=new Map<string,number>(),vertices:Projected[]=[];
    const remap=new Uint32Array(positions.length/3);
    for(let i=0;i<positions.length;i+=3){
      const v:XYZ=[positions[i],positions[i+1],positions[i+2]];
      const k=key(v);
      let id=ids.get(k);
      if(id===undefined){
        id=vertices.length;vertices.push(project(v,plane));ids.set(k,id);
      }
      remap[i/3]=id;
    }
    const seen=new Map<number,{face?:number;normal:XYZ}>();
    let group=0;
    for(let i=0;i<indices.length;i+=3) {
      const t=[remap[indices[i]],remap[indices[i+1]],remap[indices[i+2]]];
      const [a,b,c]=t.map(id=>vertices[id]);
      const n=normal(a,b,c);
      if(!n)continue;
      if(Math.abs(n[2])>1e-10)faces.push(n[2]>0?[a,b,c]:[b,a,c]);
      while(group+1<faceGroups.length && faceGroups[group+1].start<=i)group++;
      const face=faceGroups[group]?.faceIndex;
      for(let j=0;j<3;j++) {
        const u=t[j],v=t[(j+1)%3];
        const p=vertices[u],q=vertices[v];
        if(Math.hypot(p[0]-q[0],p[1]-q[1])<=1e-5)continue;
        const k=Math.min(u,v)*vertices.length+Math.max(u,v), prior=seen.get(k);
        if(!prior)seen.set(k,{face,normal:n});
        else{
          const m=prior.normal;
          const samePlane=Math.abs(n[0]*m[0]+n[1]*m[1]+n[2]*m[2])>1-1e-12;
          // Even a single curved face has a visible silhouette. Conversely,
          // individual STL triangles on one plane must not leave diagonals.
          if(!samePlane && (face===undefined || prior.face!==face || Math.sign(n[2])!==Math.sign(m[2])))
            edges.push([p,q]);
          seen.delete(k);
        }
      }
    }
    for(const k of seen.keys())edges.push([vertices[Math.floor(k/vertices.length)],vertices[k%vertices.length]]);
  }
  return visibleEdges(edges,faces);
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
function viewLines({main,dashed}:ReturnType<typeof segments>) {
  return {main:chains(main),dashed:chains(dashed)};
}

export const mmPerUnit:Readonly<Record<CadLengthUnit,number>> = {mm:1,cm:10,m:1000,inch:25.4};

/** Source mesh in part units. Placement, section level, gap and result in drawing millimetres. */
export function projectDrawing(model:CadRenderModel,view:ViewPlane|'standard',origin:Point,level:number,space:number,units:CadLengthUnit='mm',legacy=false):DraftGeometry[] {
  const mm=mmPerUnit[units];
  const {minX,minY,minZ,maxX,maxY,maxZ}=model.bounds;
  const w=(maxX-minX)*mm,h=(maxZ-minZ)*mm,depth=(maxY-minY)*mm;
  if(view==='section' && (level<=minZ*mm||level>=maxZ*mm))throw Error('Для сечения укажите Z между '+(minZ*mm).toFixed(2)+' и '+(maxZ*mm).toFixed(2)+' мм');
  function make(plane:ViewPlane,[x,y]:Point):DraftGeometry[] {
    const {main,dashed}=plane==='section'?{main:meshSection(model,2,level/mm).contours,dashed:[]}
      :legacy?{main:chains(legacySegments(model,v=>{const [u,w]=project(v,plane);return [u,w];})),dashed:[]}
      :viewLines(segments(model,plane));
    const [ox,oy]=project([(minX+maxX)/2,(minY+maxY)/2,(minZ+maxZ)/2],plane);
    const place=(lines:Point[][],style:'main'|'dashed')=>lines.map((line):DraftGeometry=>({
      type:line.length===2?'line':'polyline',style,
      points:line.map(p=>[(p[0]-ox)*mm+x,(p[1]-oy)*mm+y])
    }));
    return [...place(main,'main'),...place(dashed,'dashed')];
  }
  const [x,y]=origin;
  const result=view==='standard'?[...make('front',origin),...make('top',[x,y-(depth+h)/2-space]),
    ...make('left',[x+(w+depth)/2+space,y])]:make(view,origin);
  if(!result.length)throw Error('На выбранной плоскости нет контура');
  if(result.length>500||result.reduce((total,e)=>total+e.points.length,0)>16000)throw Error('Выберите один вид или более простую деталь');
  return result;
}
