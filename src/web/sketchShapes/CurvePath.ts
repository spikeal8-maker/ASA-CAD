import type {CadPoint2 as P} from '../../contracts/sketch';
import type {SketchCurve} from '../../contracts/sketchCurves';
import {curveEvaluator,exactCurve,type ExactCurve} from '../../application/ExactSketchCurve';
import {cross,dist,minus,plus} from '../../application/SketchShapeMath';

type Controls=Pick<SketchCurve,'mode'|'size'|'points'|'tangents'|'clockwise'>;

/** The four rational quadratic quarters of an ellipse. Recover axis
 * directions from the oriented poles, including reflected profile loops. */
export function isEllipse(net:ExactCurve){
  return net.degree===2&&net.weights?.length===9&&net.knots.length===5;
}

function ellipseArc(net:ExactCurve,ySign:number){
  const [a,,b,,opposite]=net.poles;
  const center=plus(a,minus(opposite,a),.5),u=minus(a,center),v=minus(b,center);
  const angle=Math.atan2(u[1]*ySign,u[0])*180/Math.PI;
  return ' A '+[dist(a,center),dist(b,center),angle,0,cross(u,v)*ySign>0?1:0].join(' ')+' ';
}

/** Reuse the kernel's control net. Each polynomial span up to degree three
 * is exactly one SVG cubic. Higher degrees and conics retain both endpoint
 * derivatives after each subdivision. No solver chords enter the path. */
export function curveRenderer(net:ExactCurve,tolerance=.001,ySign:1|-1=-1){
  const at=curveEvaluator(net);
  type Sample=ReturnType<typeof at>;
  const xy=([x,y]:P)=>x+' '+y*ySign;
  const arc=isEllipse(net)?ellipseArc(net,ySign):'';
  const w=net.weights?.[1]??1;
  // Near ρ=1 almost all variation occurs within a few ulps of either
  // endpoint. Evaluate the far half in its own local parameter from zero.
  const reverse=w>1?curveEvaluator({...net,poles:net.poles.slice().reverse()}):undefined;
  const weight=(t:number)=>1+2*t*(1-t)*(w-1);
  const adaptive=w!==1||net.degree>3;
  const limit=Math.max(1e-8,tolerance);
  function cubic(a:number,b:number,u:Sample,v:Sample,depth=0,sample=at):string{
    const h=b-a, p=u.point,q=v.point;
    const c=plus(p,u.derivative,h/3),d=plus(q,v.derivative,-h/3);
    if(adaptive&&depth<64){
      // On a single knot interval W*(curve - cubic) has degree <= 5 and
      // double zeros at 0 and 1. Dividing by s²(1-s)² leaves a linear
      // residual. Its endpoint norms are bounded by 3x the larger norm at
      // 1/3 and 2/3, hence 3 * 81/4 / 16 < 4 bounds the original error.
      const minWeight=w<1?.5:Math.min(weight(a),weight(b));
      const error=(s:number)=>{
        const t=a+h*s,r=1-s;
        const value=(i:number)=>p[i]*r**3+3*s*r*(r*c[i]+s*d[i])+q[i]*s**3;
        return dist([value(0),value(1)],sample(t).point)*weight(t);
      };
      const mid=a+h/2;
      if(mid!==a&&mid!==b&&4*Math.max(error(1/3),error(2/3))>limit*minWeight){
        const m=sample(mid);
        return cubic(a,mid,u,m,depth+1,sample)+cubic(mid,b,m,v,depth+1,sample);
      }
    }
    return ' C '+xy(c)+' '+xy(d)+' '+xy(q);
  }
  return (start=0,end=1,move=true)=>{
    let a=start,u=at(a),path=move?'M '+xy(u.point):'';
    if(reverse&&end>.5){
      if(a<.5)path+=cubic(a,.5,u,at(.5));
      const lo=Math.min(.5,1-a),hi=1-end;
      return path+cubic(lo,hi,reverse(lo),reverse(hi),0,reverse);
    }
    for(const knot of net.knots){
      if(knot<=a)continue;
      const b=Math.min(end,knot),v=at(b);
      path+=arc?arc+xy(v.point):cubic(a,b,u,v);
      if(b===end)break;
      a=b;u=v;
    }
    return path;
  };
}

export function curvePath(c:Controls,tolerance=.001,ySign:1|-1=-1){
  return curveRenderer(exactCurve(c),tolerance,ySign)();
}
