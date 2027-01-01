import type {CadPoint2 as P} from '../contracts/sketch';
import type {ExactCurve} from './ExactSketchCurve';

type H=[number,number,number];
const lift=(p:P,w:number):H=>[p[0]*w,p[1]*w,w];
const point=([x,y,w]:H):P=>[x/w,y/w];
const mix=(p:H,q:H,t:number):H=>[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1]),p[2]+t*(q[2]-p[2])];

/** Knot insertion in homogeneous space exposes each Bézier hull. OCC still
 * receives the original net, including all its continuity information. */
function spans({poles,degree:d,knots,multiplicities,weights}:ExactCurve){
  const k=knots.flatMap((v,i)=>Array(multiplicities[i]).fill(v) as number[]);
  const q=poles.map((p,i)=>lift(p,weights?.[i]??1));
  for(let j=1;j<knots.length-1;j++){
    const t=knots[j];
    for(let n=multiplicities[j];n<d;n++){
      const end=k.lastIndexOf(t);
      q.splice(end-n,0,q[end-n]);
      for(let i=end-n;i>end-d;i--)q[i]=mix(q[i-1],q[i],(t-k[i])/(k[i+d]-k[i]));
      k.splice(end+1,0,t);
    }
  }
  return knots.slice(1).map((_,i)=>q.slice(i*d,i*d+d+1));
}

function flat(q:H[],p:P,r:P,epsilon:number){
  const dx=r[0]-p[0],dy=r[1]-p[1],l=dx*dx+dy*dy;
  for(let i=1;i<q.length-1;i++){
    const [x,y,w]=q[i],u=x/w-p[0],v=y/w-p[1];
    const t=l?Math.max(0,Math.min(1,(u*dx+v*dy)/l)):0;
    if((u-t*dx)**2+(v-t*dy)**2>epsilon**2)return false;
  }
  return true;
}

/** Used for intersection and containment only. Positive rational weights
 * keep the whole curve inside each hull, bounding deviation from its chord. */
export function curveEnvelope(net:ExactCurve,epsilon:number){
  const points:P[]=[net.poles[0]];
  function visit(q:H[],depth:number){
    const p=points.at(-1)!,r=point(q.at(-1)!);
    if(depth>50||points.length>65536)throw Error('Слишком сложная кривая для проверки контура.');
    if(flat(q,p,r,epsilon)){points.push(r);return;}
    const right=[q.at(-1)!];
    for(let n=q.length-1;n>0;n--){
      for(let j=q.length-1;j>=q.length-n;j--)q[j]=mix(q[j-1],q[j],.5);
      right.push(q.at(-1)!);
    }
    visit(q,depth+1);
    visit(right.reverse(),depth+1);
  }
  for(const q of spans(net))visit(q,0);
  return points;
}

/** Sweep only edges whose projections overlap. The adaptive envelope can
 * contain thousands of short intervals even for an ordinary ellipse. */
export function outlineSelfIntersects(outline:P[],tolerance:number){
  const n=outline.length,eps=tolerance*tolerance;
  const cross=(a:P,b:P,c:P)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  function straddles(a:P,b:P,p:P,q:P){
    const x=cross(a,b,p),y=cross(a,b,q);
    return x>eps&&y< -eps||x< -eps&&y>eps;
  }
  const sorted=outline.map((p,i)=>{
    const q=outline[(i+1)%n];
    return {i,p,q,x:Math.min(p[0],q[0]),max:Math.max(p[0],q[0])};
  }).sort((a,b)=>a.x-b.x);
  for(let i=0;i<n;i++){
    const a=sorted[i];
    for(let j=i+1;j<n&&sorted[j].x<=a.max;j++){
      const b=sorted[j],d=Math.abs(a.i-b.i);
      if(d>1&&d<n-1&&straddles(a.p,a.q,b.p,b.q)&&straddles(b.p,b.q,a.p,a.q))return true;
    }
  }
  return false;
}
