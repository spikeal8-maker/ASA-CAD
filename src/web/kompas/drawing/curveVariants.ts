import {curveShape,isCurve} from '../../../contracts/curvePlan';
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
  if(isCurve(mode))return curveShape({kind:'curve',mode,controls:points,lo:0,hi:1});
  if(mode!=='centerAngleRect')throw Error('Неизвестный тип кривой');
  const u=delta(a,b),n=unit(normal(a,b)),v=times(n,Math.abs(dot(n,delta(a,c))));
  if(Math.abs(det(u,v))<eps)throw Error('Точки должны лежать вне одной прямой');
  const at=(x:number,y:number)=>add(a,add(times(u,x),times(v,y)));
  return line([at(1,1),at(-1,1),at(-1,-1),at(1,-1),at(1,1)]);
}
export function deformation(mode:ExtraMode,pts:Point[]){
  const [,,o,p,q]=pts;
  if(distance(o,p)<eps||q&&distance(o,q)<eps)throw Error('Укажите ненулевую длину');
  if(mode==='stretchBox')return (x:Point)=>add(x,delta(o,p));
  const s=mode==='scaleBox'?distance(o,q)/distance(o,p):1;
  const t=mode==='rotateBox'?angle(o,q)-angle(o,p):0;
  return (x:Point)=>polar(o,distance(o,x)*s,angle(o,x)+t);
}
