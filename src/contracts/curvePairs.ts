import type {Point} from './drafting';
import {distance} from './drafting';
import {delta} from './curveBase';
import {evaluator,type CurvePlan} from './curvePlan';

const cross=([x,y]:Point,[u,v]:Point)=>x*v-y*u;
type Fn=(t:number)=>Point;
function derivative(f:Fn,t:number,p:CurvePlan):Point{
  const a=Math.max(p.lo,t-1e-6),b=Math.min(p.hi,t+1e-6);
  const [x,y]=delta(f(a),f(b));
  return [x/(b-a),y/(b-a)];
}
function intervals(p:CurvePlan,f:Fn){
  const n=144;
  const samples=Array.from({length:n+1},(_,i)=>f(p.lo+(p.hi-p.lo)*i/n));
  return samples.slice(1).map((b,i)=>{
    const a=samples[i],t=p.lo+(p.hi-p.lo)*i/n,h=(p.hi-p.lo)/n;
    const c=f(t+h/2),pad=2*distance(c,[(a[0]+b[0])/2,(a[1]+b[1])/2])+1e-7;
    return {t,h,a,v:delta(a,b),x:Math.min(a[0],b[0])-pad,X:Math.max(a[0],b[0])+pad,
      y:Math.min(a[1],b[1])-pad,Y:Math.max(a[1],b[1])+pad};
  });
}
export function closed(p:CurvePlan){
  return p.mode.startsWith('ellipse')&&p.mode!=='ellipseArc'&&p.lo===0&&p.hi===1;
}
// Use small parameter boxes only for seeds. Newton iterations run on both
// original evaluators, including weights, tangency and previous bounds.
export function pairRoots(p:CurvePlan,q:CurvePlan){
  const f=evaluator(p),g=evaluator(q),left=intervals(p,f),right=intervals(q,g);
  const hits:{t:number;u:number;side:number}[]=[];
  for(const a of left)for(const b of right){
    if(a.X<b.x||b.X<a.x||a.Y<b.y||b.Y<a.y)continue;
    const d=delta(a.a,b.a),det=cross(a.v,b.v);
    const seed=(v:Point)=>Math.abs(det)<1e-15?.5:Math.min(1,Math.max(0,cross(d,v)/det));
    let t=a.t+a.h*seed(b.v),u=b.t+b.h*seed(a.v);
    for(let i=0;i<18;i++){
      const x=f(t),y=g(u),r=delta(x,y),v=derivative(f,t,p),w=derivative(g,u,q),j=cross(v,w);
      if(Math.abs(j)<=1e-7*Math.hypot(...v)*Math.hypot(...w)||!Number.isFinite(j))break;
      const dt=cross(r,w)/j,du=cross(r,v)/j;
      if(distance(x,y)<1e-8&&Math.abs(dt)+Math.abs(du)<1e-9){
        if(closed(p)){if(t>1-1e-8)t=0;}
        else if(t<=p.lo+1e-7||t>=p.hi-1e-7)break;
        if(closed(q)&&u>1-1e-8)u=0;
        if(!hits.some(h=>Math.abs(h.t-t)<1e-7&&Math.abs(h.u-u)<1e-7))
          hits.push({t,u,side:Math.sign(j)});
        break;
      }
      t+=dt;u+=du;
      if(t<a.t-a.h||t>a.t+2*a.h||u<b.t-b.h||u>b.t+2*b.h||
        t<p.lo-1e-9||t>p.hi+1e-9||u<q.lo-1e-9||u>q.hi+1e-9)break;
      t=Math.min(p.hi,Math.max(p.lo,t));u=Math.min(q.hi,Math.max(q.lo,u));
    }
  }
  return hits.sort((a,b)=>a.t-b.t);
}
