import type {CadPoint2 as P} from '../contracts/sketch';
import type {SketchCurve} from '../contracts/sketchCurves';
import {dist,minus,plus} from './SketchShapeMath';
import {ellipseAxes} from './SketchSampledCurves';

export interface ExactCurve {
  poles:P[];
  degree:number;
  knots:number[];
  multiplicities:number[];
  weights?:number[];
}

function uniform(poles:P[],degree:number,spans:number,inner:number):ExactCurve{
  const knots=Array.from({length:spans+1},(_,i)=>i/spans);
  return {poles,degree,knots,multiplicities:knots.map((_,i)=>i&&i<spans?inner:degree+1)};
}

/** The persisted control points define the curve, including its endpoint
 * derivatives. The chord count is only a solver and display parameter. */
export function exactCurve(c:Pick<SketchCurve,'mode'|'size'|'points'|'tangents'|'clockwise'>):ExactCurve{
  const p=c.points,n=p.length-1;
  if(c.mode==='sketch.ellipse'){
    const {u,v,r,h}=ellipseAxes(p);
    const square=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1],[1,0]];
    const poles=square.map(([x,y])=>plus(plus(p[0],u,x*r),v,y*(c.clockwise?-h:h)));
    return {...uniform(poles,2,4,2),weights:poles.map((_,i)=>i%2?Math.SQRT1_2:1)};
  }
  for(const end of [0,1] as const){
    const tangent=c.tangents?.[end];
    if(!tangent)continue;
    const origin=end?p[c.mode==='sketch.conic'?1:n]:p[0];
    const handle=p[c.mode==='sketch.conic'?2:end?n-1:1];
    const length=dist(handle,origin);
    if(!(length>1e-8)||dist(plus(origin,tangent,length),handle)>length*1e-6+1e-8)
      throw Error('Управляющая точка не лежит на сохранённой касательной.');
  }
  if(c.mode==='sketch.conic'){
    const rho=c.size!;
    return {...uniform([p[0],p[2],p[1]],2,1,1),weights:[1,rho/(1-rho),1]};
  }
  if(c.mode==='sketch.controlSpline'){
    const degree=Math.min(n,5);
    return uniform([...p],degree,p.length-degree,1);
  }
  // Each uniform Catmull–Rom span is a cubic Hermite arc. Its two inner
  // Bézier poles are endpoint +/- derivative / 3. At a join the average
  // of these adjacent handles is the fit point, so double knots suffice.
  const poles:P[]=[p[0]];
  for(let i=0;i<n;i++){
    poles.push(plus(p[i],minus(p[i+1],p[Math.max(0,i-1)]),1/6),
      plus(p[i+1],minus(p[Math.min(n,i+2)],p[i]),-1/6));
  }
  poles.push(p[n]);
  return uniform(poles,3,n,2);
}

/** Homogeneous de Boor recursion. The final two de Boor points also
 * determine the exact derivative, before division by the homogeneous w. */
export function curveEvaluator(net:ExactCurve){
  const {poles,degree:d,knots,multiplicities,weights}=net;
  const k=knots.flatMap((v,i)=>Array(multiplicities[i]).fill(v) as number[]);
  const q=Array.from({length:d+1},()=>[0,0,0]);
  return (t:number)=>{
    if(!(t>=0&&t<=1))throw Error('Параметр кривой вне диапазона [0,1].');
    let span=d;
    while(span+1<poles.length&&t>=k[span+1])span++;
    for(let i=0;i<=d;i++){
      const index=span-d+i,w=weights?.[index]??1;
      q[i][0]=poles[index][0]*w;q[i][1]=poles[index][1]*w;q[i][2]=w;
    }
    let dx=0,dy=0,dw=0;
    for(let r=1;r<=d;r++)for(let j=d;j>=r;j--){
      const i=span-d+j,dt=k[i+d-r+1]-k[i],a=(t-k[i])/dt;
      const u=q[j-1],v=q[j];
      if(r===d){
        dx=d*(v[0]-u[0])/dt;dy=d*(v[1]-u[1])/dt;dw=d*(v[2]-u[2])/dt;
      }
      for(let m=0;m<3;m++)v[m]=(1-a)*u[m]+a*v[m];
    }
    const w=q[d][2],x=q[d][0]/w,y=q[d][1]/w;
    return {point:[x,y] as P,derivative:[(dx-x*dw)/w,(dy-y*dw)/w] as P};
  };
}

export const curvePoint=(net:ExactCurve,t:number):P=>curveEvaluator(net)(t).point;

// 10-point Gauss–Legendre integrates polynomials of degree <= 19, including
// the second moments of all polynomial profiles up to degree five.
const gauss=[
  [.1488743389816312,.2955242247147529],[.4333953941292472,.2692667193099963],
  [.6794095682990244,.219086362515982],[.8650633666889845,.1494513491505806],
  [.9739065285171717,.0666713443086881],
];

export function integrateCurve(net:ExactCurve,visit:(x:number,y:number,dx:number,dy:number,w:number)=>void){
  const at=curveEvaluator(net);
  intervals(net,(a,b)=>{
    const h=(b-a)/2,m=a+h;
    for(const [x,w] of gauss)for(const t of [m-h*x,m+h*x]){
      const {point:p,derivative:d}=at(t);
      visit(p[0],p[1],d[0],d[1],w*h);
    }
  });
}

function intervals(net:ExactCurve,interval:(a:number,b:number)=>void){
  if(net.weights&&net.knots.length===2){
    // A large rational weight concentrates the derivative at both ends.
    let b=.5;
    const n=Math.max(2,Math.ceil(Math.log2(net.weights[1]))+2);
    for(let i=0;i<=n;i++){
      const a=i===n?0:b/2;
      if(a<b){interval(a,b);if(1-b<1-a)interval(1-b,1-a);}
      b=a;
    }
  }else for(let i=1;i<net.knots.length;i++)interval(net.knots[i-1],net.knots[i]);
}

/** Speed is the norm of the derivative, not a polynomial. A steep arch
 * can have a narrow minimum between the Gauss points of one span. */
export function curveLength(net:ExactCurve){
  const at=curveEvaluator({...net,poles:net.poles.map(p=>minus(p,net.poles[0]))});
  let total=0,budget=8192;
  function rule(a:number,b:number){
    const h=(b-a)/2,m=a+h;
    let length=0;
    for(const [x,w] of gauss)for(const t of [m-h*x,m+h*x]){
      length+=Math.hypot(...at(t).derivative)*w*h;
    }
    return length;
  }
  function refine(a:number,b:number,coarse:number,depth:number):number{
    const m=(a+b)/2,left=rule(a,m),right=rule(m,b),next=left+right;
    if(Math.abs(next-coarse)<=1e-11*Math.max(1,next))return next;
    if(--budget<=0||depth>32||m===a||m===b)throw Error('Не удалось уточнить длину кривой.');
    return refine(a,m,left,depth+1)+refine(m,b,right,depth+1);
  }
  intervals(net,(a,b)=>{total+=refine(a,b,rule(a,b),0);});
  return total;
}

export function signedCurveArea(c:SketchCurve){
  let a=0;
  integrateCurve(exactCurve(c),(x,y,dx,dy,w)=>{a+=(x*dy-y*dx)*w/2;});
  return a;
}
