import type { CadPoint2 as P } from '../contracts/sketch';
import type { ShapeInput } from '../contracts/sketchShapes';
import { chain, dist, dot, eps, left, length, minus, plus, tau, unit } from './SketchShapeMath';

// The solver works on stable chord IDs. ExactSketchCurve converts the same
// controls directly to a single analytic OCC edge.
function splineThrough(p:readonly P[],samples:number) {
  const end=p.length-1, out:P[]=[];
  // Cubic Catmull–Rom interpolation. Always include each original fit point.
  const pieces=Math.ceil(samples/end);
  for(let i=0;i<end;i++) {
    const a=p[i],b=p[i+1];
    const m=minus(b,p[Math.max(0,i-1)]), n=minus(p[Math.min(end,i+2)],a);
    for(let k=0;k<pieces;k++) {
      const t=k/pieces, u=1-t;
      out.push(plus(plus(plus(a,minus(b,a),t*t*(3-2*t)),m,t*u*u/2),n,-u*t*t/2));
    }
  }
  return [...out,p[end]];
}

export function splineControl(p:readonly P[],samples:number) {
  const degree=Math.min(p.length-1,5), end=p.length-degree;
  // Clamped uniform B-spline, evaluated by de Boor's recursion.
  const knot=(i:number)=>Math.max(0,Math.min(end,i-degree));
  return Array.from({length:samples+1},(_,k)=>{
    const t=k/samples*end, span=Math.min(end-1,Math.floor(t));
    const q=p.slice(span,span+degree+1);
    for(let order=1;order<=degree;order++) for(let j=degree;j>=order;j--){
      const a=knot(span+j), b=knot(span+j+degree-order+1);
      q[j]=plus(q[j-1],minus(q[j],q[j-1]),(t-a)/(b-a));
    }
    return q[degree];
  });
}

export function ellipseAxes([a,b,c]:readonly P[]) {
  const u=unit(a,b),v=left(u),r=dist(a,b);
  const offset=minus(c,a), ratio=dot(offset,u)/r;
  if (Math.abs(ratio)>=1) throw new Error('Укажите точку между концами главной оси');
  const h=length(Math.abs(dot(offset,v))/Math.sqrt(1-ratio*ratio),'Радиус');
  return {u,v,r,h};
}

export function sampleShape({points,mode,size,segments=48}:ShapeInput) {
  if (!Number.isInteger(segments)||segments<12||segments>96) throw new Error('Задайте от 12 до 96 отрезков');
  if (points.length<3 || points.length>64) throw new Error('Укажите от 3 до 64 точек');
  const [a,b,c]=points;
  if (mode==='sketch.ellipse') {
    const {u,v,r,h}=ellipseAxes(points);
    return chain(Array.from({length:segments},(_,i)=>
      plus(plus(a,u,r*Math.cos(tau*i/segments)),v,h*Math.sin(tau*i/segments))));
  }
  if (mode==='sketch.conic') {
    const rho=size??.5;
    if (!(rho>0&&rho<1)) throw new Error('Коэффициент ρ должен быть между 0 и 1');
    if (Math.abs(dot(minus(c,a),left(unit(a,b))))<eps) throw new Error('Вершина должна лежать вне хорды');
    return chain(Array.from({length:segments+1},(_,i)=>{
      const t=i/segments, u=1-t, w=2*rho/(1-rho)*u*t, d=u*u+t*t+w;
      return plus(plus(a,minus(c,a),w/d),minus(b,a),t*t/d);
    }),false);
  }
  const vertices=mode==='sketch.spline'?splineThrough(points,segments):splineControl(points,segments);
  return chain(vertices,false);
}
