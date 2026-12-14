import {angle,distance,polar,type Point,type DraftGeometry as G} from '../../../contracts/drafting';
import {add,delta,dot,midpoint,tau} from './geometry';
import {eps,normal,unit} from './curveMath';
import type {ExtraMode} from './extraTools';

function times(a:Point,n:number):Point{return [a[0]*n,a[1]*n];}
const det=(u:Point,v:Point)=>u[0]*v[1]-u[1]*v[0];

export function variant(mode:ExtraMode,points:Point[],sweep:number):G {
  const [a,b,c,d]=points;
  const line=(points:Point[]):G=>({type:'polyline',style:'main',points});
  if(distance(a,b)<eps)throw Error('Нужны разные точки');
  if(mode==='arcSweep'){
    if(!Number.isFinite(sweep)||Math.abs(sweep)>=360||Math.abs(sweep)<.001)throw Error('Укажите ненулевой угол меньше 360° по модулю');
    const o=polar(midpoint(a,b),distance(a,b)/(2*Math.tan(sweep*Math.PI/360)),normal(a,b));
    return {type:'arc',points:sweep>0?[o,a,b]:[o,b,a],style:'main'};
  }
  if(mode==='ellipseBox')return {type:'ellipse',points:[midpoint(a,b),b],style:'main'};
  if(mode==='splinePoles'){
    // Open quadratic B-spline, five control points, three spans.
    const [a,b,c,d,e]=points,m=midpoint(b,c),n=midpoint(c,d);
    const out=[a];
    for(const [x,y,z] of [[a,b,m],[m,c,n],[n,d,e]]){
      for(let i=1;i<=32;i++){
        const t=i/32;
        out.push(add(add(times(x,(1-t)**2),times(y,2*t*(1-t))),times(z,t*t)));
      }
    }
    return line(out);
  }
  let o=a,u=delta(a,b);
  const n=unit(normal(a,b));
  let v=times(n,Math.abs(dot(n,delta(a,c))));
  if(mode==='ellipsePara'){
    o=midpoint(a,c);u=delta(o,midpoint(a,b));v=delta(o,midpoint(b,c));
  }
  if(mode==='ellipseCenterPara')v=delta(b,c);
  if(mode==='ellipseFit'){
    // In the basis AB, AC the metric is [[1,k],[k,1]].
    v=delta(a,c);
    const q=delta(a,d),x=det(q,v)/det(u,v),y=det(u,q)/det(u,v);
    const k=(1-x*x-y*y)/(2*x*y);
    if(!(Math.abs(k)<1-eps))throw Error('Эти точки не определяют единственный эллипс');
    v=times(delta(times(u,k),v),1/Math.sqrt(1-k*k));
  }
  if(Math.abs(det(u,v))<eps)throw Error('Точки должны лежать вне одной прямой');
  const at=(x:number,y:number)=>add(o,add(times(u,x),times(v,y)));
  if(mode==='centerAngleRect')return line([at(1,1),at(-1,1),at(-1,-1),at(1,-1),at(1,1)]);
  const end=mode==='ellipseArc'?(Math.atan2(det(u,delta(o,d)),det(delta(o,d),v))+tau)%tau:tau;
  if(end<eps)throw Error('Укажите другое направление');
  return line(Array.from({length:129},(_,i)=>at(Math.cos(end*i/128),Math.sin(end*i/128))));
}
export function deformation(mode:ExtraMode,pts:Point[]){
  const [,,o,p,q]=pts;
  if(distance(o,p)<eps||q&&distance(o,q)<eps)throw Error('Укажите ненулевую длину');
  if(mode==='stretchBox')return (x:Point)=>add(x,delta(o,p));
  const s=mode==='scaleBox'?distance(o,q)/distance(o,p):1;
  const t=mode==='rotateBox'?angle(o,q)-angle(o,p):0;
  return (x:Point)=>polar(o,distance(o,x)*s,angle(o,x)+t);
}
