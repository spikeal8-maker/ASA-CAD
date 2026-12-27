import type { CadRenderModel } from '../contracts/render';
import { distance, type Point } from '../contracts/drafting';

type XYZ=readonly [number,number,number];
const key=(p:readonly number[])=>p.map(x=>Math.round(x*1e5)).join(',');
const edgeKey=(p:readonly number[],q:readonly number[])=>[key(p),key(q)].sort().join('/');

/** Only for identifying unchanged views on old sheets. The old algorithm's
 * insertion order, rounding and tessellation rules are part of that signature. */
export function legacySegments(model:CadRenderModel,project:(v:XYZ)=>Point) {
  const edges=new Map<string,[Point,Point]>();
  function add(p:XYZ,q:XYZ) {
    const a=project(p),b=project(q);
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
      const [a,b,c]=t.map(p=>project(p));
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
