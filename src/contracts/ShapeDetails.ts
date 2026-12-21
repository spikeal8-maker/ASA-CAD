import type {Primitive,XY} from './primitive';
import type {V3} from './spatial';

export const maxRadius=(p:Primitive)=>Math.min(p.width,p.length,p.height)/2;
// The independent Y stretch is applied to the entire cylinder after modelling.
export const maxBevel=(p:Primitive)=>Math.min(p.width,p.height)/2;
export function fitDetails(p:Primitive):Primitive{
  if(p.kind==='box'&&p.radius!==undefined&&p.radius>maxRadius(p))return {...p,radius:maxRadius(p)};
  if(p.kind==='cylinder'&&p.bevel!==undefined&&p.bevel>maxBevel(p))return {...p,bevel:maxBevel(p)};
  return p;
}

const count=(n:number,lo:number,hi:number)=>Number.isInteger(n)&&n>=lo&&n<=hi;
const size=(n:number,hi:number)=>Number.isFinite(n)&&n>=0&&n<=hi;
export function checkDetails(p:Primitive,objects:boolean){
  const kind=p.kind;
  if(p.sides!==undefined&&(!count(p.sides,3,64)||
    !(kind==='hexagon'||kind==='octagon'||(objects&&kind==='cylinder'))))
    throw Error('Укажите от 3 до 64 граней');
  if(p.radius!==undefined&&(!objects||kind!=='box'||!size(p.radius,maxRadius(p))))
    throw Error('Радиус не должен превышать половину меньшего размера бруска');
  if(p.bevel!==undefined&&(!objects||kind!=='cylinder'||!size(p.bevel,maxBevel(p))))
    throw Error('Скос не должен превышать половину диаметра или высоты цилиндра');
  if(p.steps!==undefined&&(!objects||!(kind==='box'&&count(p.steps,1,10)||kind==='sphere'&&count(p.steps,3,24))))
    throw Error('Укажите от 1 до 10 шагов для бруска или от 3 до 24 для шара');
  if(p.segments!==undefined&&(!objects||!(kind==='roundRoof'&&count(p.segments,3,128)||
     kind==='cylinder'&&count(p.segments,1,10))))throw Error('Проверьте число сегментов дуги');
}

export const facetedSphere=(p:Primitive)=>p.kind==='sphere'&&(p.steps??24)<24;
export const facetedCylinder=(p:Primitive)=>p.kind==='cylinder'&&(p.sides??64)<64;
export const hasDetails=(p:Primitive)=>facetedSphere(p)||facetedCylinder(p)||
  (p.kind==='box'&&!!p.radius)||(p.kind==='cylinder'&&!!p.bevel);

/** Axial section as [local radius, height]. One segment produces a chamfer.
 * Include the equator just once when opposite bevels touch. */
function shoulders(r:number,height:number,b:number,n:number):XY[]{
  if(!b)return [[r,0],[r,height]];
  const profile:XY[]=[[r-b,0]];
  for(let i=1;i<n;i++){
    const t=i*Math.PI/(2*n);
    profile.push([r-b+b*Math.sin(t),b*(1-Math.cos(t))]);
  }
  const top=profile.map(([x,z]):XY=>[x,height-z]).reverse();
  profile.push([r,b]);
  if(height>2*b)profile.push([r,height-b]);
  return profile.concat(top);
}
export const cylinderProfile=(p:Primitive)=>shoulders(p.width/2,p.height,p.bevel??0,p.segments??1);

// Each point is a corner centre plus the sampled radial direction. Keeping the
// centre apart gives flat faces between the rounded edges of a non-square box.
type Ray=[number,number,number,number];
function corners(x:number,y:number,n:number){
  const signs:XY[]=[[1,1],[-1,1],[-1,-1],[1,-1]];
  const rays:Ray[]=[];
  for(const [k,[u,v]] of signs.entries()){
    for(let i=0;i<=n;i++){
      const c=i===n?0:Math.cos(i*Math.PI/(2*n)),s=i===n?1:Math.sin(i*Math.PI/(2*n));
      rays.push([u*x,v*y,u*(k%2?s:c),v*(k%2?c:s)]);
    }
  }
  return rays;
}
/** Preserve the nominal extents for odd-sided sections too. */
function directions(n:number):Ray[]{
  const points=Array.from({length:n},(_,i):XY=>[-Math.sin(i*2*Math.PI/n),Math.cos(i*2*Math.PI/n)]);
  function normalize(k:number){
    const values=points.map(pt=>pt[k]),lo=Math.min(...values),hi=Math.max(...values);
    return (t:number)=>2*(t-lo)/(hi-lo)-1;
  }
  const x=normalize(0),y=normalize(1);
  return points.map(([u,v])=>[0,0,x(u),y(v)]);
}
function sections(p:Primitive):{rays:Ray[];levels:XY[]}{
  if(p.kind==='box'){
    const r=p.radius!,n=p.steps??5;
    return {rays:corners(p.width/2-r,p.length/2-r,n),levels:shoulders(r,p.height,r,n)};
  }
  if(p.kind==='sphere'){
    // Alternate adding meridians and parallels. Both poles, the equator and
    // all four cardinal directions remain present even at the lowest setting.
    const n=p.steps!,r=p.width/2,m=Math.floor(n/2)*2;
    const levels:XY[]=[[0,0]];
    for(let i=1;i<m;i++)levels.push([r*Math.sin(Math.PI*i/m),r*(1-Math.cos(Math.PI*i/m))]);
    levels.push([0,p.width]);
    return {rays:directions(4*Math.ceil(n/2)),levels};
  }
  return {rays:directions(p.sides??64),levels:cylinderProfile(p)};
}

/** Minimum coordinate on an inclined plane, before world placement. */
export function detailSupport(p:Primitive,x:number,y:number,z:number){
  if(p.kind==='cylinder'&&!facetedCylinder(p)){
    const d=Math.hypot(x,y);
    return Math.min(...cylinderProfile(p).map(([r,h])=>h*z-r*d));
  }
  const {rays,levels}=sections(p);
  let low=Infinity;
  for(const [cx,cy,u,v] of rays){
    const o=x*cx+y*cy,d=x*u+y*v;
    for(const [r,h] of levels)low=Math.min(low,o+r*d+h*z);
  }
  return low;
}

/** Closed, outward-oriented planar faces. Adjacent faces share the same vertex
 * objects, including poles and collapsed sections at the maximum radius. */
export function detailFacets(p:Primitive):V3[][]{
  const {rays,levels}=sections(p);
  const faces:V3[][]=[];
  let previous:V3[]=[];
  function add(path:V3[]){
    const loop=[...new Set(path)];
    if(loop.length>=3)faces.push(loop);
  }
  for(const [r,z] of levels){
    const vertices=new Map<string,V3>();
    const ring=rays.map(([cx,cy,u,v]):V3=>{
      const x=cx+r*u,y=cy+r*v,key=x+','+y;
      if(!vertices.has(key))vertices.set(key,[x,y,z]);
      return vertices.get(key)!;
    });
    if(!previous.length)add([...ring].reverse());
    else for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length;
      add([previous[i],previous[j],ring[j],ring[i]]);
    }
    previous=ring;
  }
  add(previous);
  return faces;
}
