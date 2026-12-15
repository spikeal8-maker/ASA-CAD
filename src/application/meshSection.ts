import type { CadRenderModel } from '../contracts/render';

export const sectionPlanes=['YZ','XZ','XY'] as const;
export type SectionAxis=0|1|2;
type Pair=[number,number];

/** Intersect the actual display triangles, never the projected drawing.
 * Classify all vertices on the plane on the same side so an edge on a seam
 * is counted once. Only closed chains participate in hatching. */
export function meshSection(model:CadRenderModel,axis:SectionAxis,offset:number){
  const u=axis===0?1:0,v=axis===2?1:2;
  const {minX,minY,minZ,maxX,maxY,maxZ}=model.bounds;
  const min=[minX,minY,minZ],max=[maxX,maxY,maxZ];
  // OCC bounds include tolerances. The slider ends belong on the actual
  // triangulated faces. At the high end keep the lower half-space instead.
  let low=Infinity,high=-Infinity;
  for(const {positions:p} of model.meshes)for(let i=axis;i<p.length;i+=3){
    low=Math.min(low,p[i]);high=Math.max(high,p[i]);
  }
  if(!Number.isFinite(low)){low=min[axis];high=max[axis];}
  const above=(x:number)=>offset===high?x>=offset:x>offset;
  const w=max[u]-min[u],h=max[v]-min[v],span=Math.max(w,h,1e-6);
  const x=min[u],y=max[v],factor=1000/span;
  const scale=(p:number,i:number)=>i===u?(p-x)*factor:(y-p)*factor;
  const points:Pair[]=[],index=new Map<string,number>(),adj:number[][]=[];
  const edges:[number,number][]=[];
  function vertex(a:number,b:number){
    const key=Math.round(a*1e4)+','+Math.round(b*1e4);
    let id=index.get(key);
    if(id===undefined){
      id=points.length;points.push([a,b]);index.set(key,id);adj.push([]);
    }
    return id;
  }
  for(const {positions:p,indices} of model.meshes){
    function crossing(i:number,j:number){
      // Both owners of a shared edge must use the exact same interpolation.
      if(p[i+axis]>p[j+axis])[i,j]=[j,i];
      const t=(offset-p[i+axis])/(p[j+axis]-p[i+axis]);
      const at=(k:number)=>scale(p[i+k]+(p[j+k]-p[i+k])*t,k);
      return vertex(at(u),at(v));
    }
    for(let i=0;i<indices.length;i+=3){
      const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
      const A=above(p[a+axis]),B=above(p[b+axis]),C=above(p[c+axis]);
      if(A===B&&B===C)continue;
      const start=A!==B?crossing(a,b):crossing(a,c);
      const end=B!==C?crossing(b,c):crossing(a,c);
      if(start===end)continue;
      adj[start].push(edges.length);adj[end].push(edges.length);
      edges.push([start,end]);
    }
  }
  const done=new Set<number>(),paths:string[]=[],open:string[]=[];
  const contours:Pair[][]=[];
  const millimeters=(id:number):Pair=>[x+points[id][0]/factor,y-points[id][1]/factor];
  const pos=(i:number)=>points[i].map(k=>+k.toFixed(4)).join(' ');
  for(let e=0;e<edges.length;e++){
    if(done.has(e))continue;
    const start=edges[e][0];
    const loop=[millimeters(start)];
    let edge:number|undefined=e,at=start,path='M'+pos(at);
    do{
      done.add(edge);
      const [a,b]=edges[edge];at=a===at?b:a;
      if(at===start)break;
      loop.push(millimeters(at));
      path+='L'+pos(at);
      edge=adj[at].find(i=>!done.has(i));
    }while(edge!==undefined);
    if(at===start){
      if(loop.length>2){paths.push(path+'Z');contours.push([...loop,loop[0]]);}
    }
    else open.push(path);
  }
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [a,b] of points){
    x0=Math.min(x0,a);x1=Math.max(x1,a);
    y0=Math.min(y0,b);y1=Math.max(y1,b);
  }
  const pad=Math.max(1,Math.max(x1-x0,y1-y0)*0.035);
  const box=edges.length?[x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad]:[0,0,1000,1000];
  return {contours,paths:paths.join(''),open:open.join(''),box,low,high};
}