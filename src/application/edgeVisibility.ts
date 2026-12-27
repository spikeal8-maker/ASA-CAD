import type { Point } from '../contracts/drafting';

/** Orthographic coordinates (sheet x, sheet y, depth towards the observer). */
export type Projected = readonly [number, number, number];
export type Edge = readonly [Projected, Projected];
export type Segment = [Point, Point];
export type Facet = readonly [Projected, Projected, Projected];
type Interval = [number, number];

const depthTolerance = 1e-6;
const tooComplex = () => Error('Слишком сложная проекция. Выберите один вид или упростите деталь.');

export function side(a: Projected, b: Projected, p: Projected) {
  return (b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0]);
}

/** A straight edge meets a triangle's projected half-spaces in one interval.
 * Inside it both depths are affine, so one further cut suffices even where
 * an edge passes through a sloping face. Coplanar edges stay visible. */
function covered(p: Projected, q: Projected, face: Facet): Interval | undefined {
  const [a,b,c] = face;
  const area = side(a,b,c); // indexed counterclockwise, never edge-on
  let lo=0, hi=1;
  for(let i=0;i<3;i++){
    const u=face[i],v=face[(i+1)%3];
    const start=side(u,v,p), end=side(u,v,q);
    if(start < -area*1e-10){
      if(end < -area*1e-10)return;
      lo=Math.max(lo,start/(start-end));
    }else if(end < -area*1e-10)hi=Math.min(hi,start/(start-end));
    if(hi<=lo)return;
  }
  function depth(t:number) {
    const point:Projected=[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,p[2]+(q[2]-p[2])*t];
    return a[2]-point[2]+(side(c,a,point)*(b[2]-a[2])+side(a,b,point)*(c[2]-a[2]))/area;
  }
  const first=depth(lo),last=depth(hi);
  if(first<=depthTolerance && last<=depthTolerance)return;
  if(first<0)lo+=(hi-lo)*first/(first-last);
  else if(last<0)hi-=(hi-lo)*last/(last-first);
  return [lo,hi];
}

interface Node {
  x0:number; x1:number; y0:number; y1:number; front:number;
  faces?:Facet[];
  children?:Node[];
}

/** Projected bounding volumes reject distant triangles and entire bodies
 * behind the edge before clipping. Leaf faces are shared with the mesh. */
function index(faces:Facet[]): Node {
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,front=-Infinity;
  for(const tri of faces)for(const p of tri){
    x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);
    y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);
    front=Math.max(front,p[2]);
  }
  const node:Node={x0,x1,y0,y1,front};
  if(faces.length<=12)node.faces=faces;
  else {
    const axis=x1-x0>y1-y0?0:1;
    const center=(tri:Facet)=>tri[0][axis]+tri[1][axis]+tri[2][axis];
    faces.sort((a,b)=>center(a)-center(b));
    const mid=faces.length>>1;
    node.children=[index(faces.slice(0,mid)),index(faces.slice(mid))];
  }
  return node;
}

type Event = {at:number; point:Point; total:number; visible:number};

/** Overlapping projections may have different endpoints. Sweep each support
 * line once and prefer solid strokes wherever any visible portion exists. */
function strokes(lines:Map<string,Event[]>) {
  const main:Segment[]=[],dashed:Segment[]=[];
  for(const events of lines.values()){
    events.sort((a,b)=>a.at-b.at);
    let total=0,visible=0,prev=events[0];
    for(const e of events){
      if(total>0 && e.at-prev.at>1e-5)(visible>0?main:dashed).push([prev.point,e.point]);
      total+=e.total;
      visible+=e.visible;
      prev=e;
    }
  }
  return {main,dashed};
}

export function visibleEdges(edges:Edge[],faces:Facet[]) {
  const tree=index(faces);
  const lines=new Map<string,Event[]>();
  // Bound even the pathological case of thousands of coincident shells.
  let budget=4_000_000,spans=0;
  for(const [p,q] of edges){
    const dx=q[0]-p[0],dy=q[1]-p[1];
    const axis=Math.abs(dx)>=Math.abs(dy)*(1-1e-10)?0:1;
    const slope=axis===0?dy/dx:dx/dy;
    const offset=p[1-axis]-slope*p[axis];
    const key=axis+':'+Math.round(slope*1e9)+':'+Math.round(offset*1e5);
    const events=lines.get(key)??[];
    lines.set(key,events);
    const x0=Math.min(p[0],q[0]),x1=Math.max(p[0],q[0]);
    const y0=Math.min(p[1],q[1]),y1=Math.max(p[1],q[1]);
    const back=Math.min(p[2],q[2]);
    const intervals:Interval[]=[];
    function visit(node:Node) {
      if(--budget<0)throw tooComplex();
      if(node.front<=back+depthTolerance||node.x0>x1||node.x1<x0||node.y0>y1||node.y1<y0)return;
      if(node.children)node.children.forEach(visit);
      if(node.faces)for(const face of node.faces){
        if(--budget<0)throw tooComplex();
        const hidden=covered(p,q,face);
        if(hidden)intervals.push(hidden);
      }
    }
    visit(tree);
    const point=(t:number):Point=>t===1?[q[0],q[1]]:[p[0]+dx*t,p[1]+dy*t];
    const span=(start:number,end:number,visible:boolean)=>{
      if(end<=start || (end-start)*Math.abs(q[axis]-p[axis])<1e-5)return;
      if(++spans>120_000)throw tooComplex();
      const a=point(start),b=point(end),sign=a[axis]<b[axis]?1:-1;
      events.push({point:a,at:a[axis],total:sign,visible:visible?sign:0},
        {point:b,at:b[axis],total:-sign,visible:visible?-sign:0});
    };
    intervals.sort((a,b)=>a[0]-b[0]);
    let cursor=0,last=0;
    for(const [lo,hi] of intervals){
      if(lo>last+1e-10) {
        span(cursor,last,false); span(last,lo,true); cursor=lo;
      }
      last=Math.max(last,hi);
    }
    span(cursor,last,false);
    span(last,1,true);
  }
  return strokes(lines);
}
