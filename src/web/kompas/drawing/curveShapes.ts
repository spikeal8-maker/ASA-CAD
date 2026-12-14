import {angle,distance,polar,type Point,type DraftGeometry as G,type DraftEntity as Entity} from '../../../contracts/drafting';
import {delta,dot,isLinear,midpoint} from './geometry';
import {at,common,eps,normal,parameter,tangentSolution,turn,unit} from './curveMath';
import {variant} from './curveVariants';
import {construct} from './construction';
import type {ExtraMode} from './extraTools';

export function shapes(mode:ExtraMode,points:Point[],refs:Entity[],gap:number,count:number,sweep=90):G[]{
  const [a,b,c,d]=points;
  const [e,f]=refs;
  const line=(a:Point,b:Point):G=>({type:'line',points:[a,b],style:'main'});
  const arc=(o:Point,a:Point,b:Point):G=>({type:'arc',points:[o,a,b],style:'main'});
  const point=(p:Point):G=>({type:'point',points:[p],style:'main'});
  const circle=(o:Point,r:number):G=>({type:'circle',points:[o,polar(o,r,0)],style:'main'});
  if(mode==='ellipseTangent'){
    const row=(g:Entity)=>{
      const [x,y]=g.points,n=unit(normal(x,y));
      return [n[0]**2,n[1]**2,dot(delta(x,c),n)**2];
    };
    const [u,v,w]=row(e),[i,j,k]=row(f),det=u*j-v*i;
    const rx=(w*j-v*k)/det,ry=(u*k-w*i)/det;
    if(Math.abs(det)<eps||!(rx>0&&ry>0))throw Error('Для этого центра нет единственного осевого эллипса');
    return [{type:'ellipse',points:[c,[c[0]+Math.sqrt(rx),c[1]+Math.sqrt(ry)]],style:'main'}];
  }
  if(mode.startsWith('ellipse')||['centerAngleRect','arcSweep','splinePoles'].includes(mode))return [variant(mode,points,sweep)];
  if(mode==='pointGap'){
    if(gap<=0||distance(a,b)<eps)throw Error('Проверьте расстояние и направление');
    return [point(polar(a,gap,angle(a,b)))];
  }
  if(mode==='guideOuter')return [construct('tangentLine',[b,c],'auxiliary',undefined,e)];
  if(mode==='onCurve')return [point(at(e,parameter(e,a)))];
  if(mode==='dividePoints'){
    const n=e.type==='circle'?count:count-1;
    return Array.from({length:count},(_,i)=>point(at(e,i/n)));
  }
  if(mode==='commonTangent'||mode==='guideCommon')return [{type:'line',points:common(e,f,c),style:'main'}];
  if(mode==='crossPoint')return [point(tangentSolution(refs,c,0).o)];
  if(mode==='touchTwo'||mode==='touchThree'){
    const {o,r}=tangentSolution(refs,points.at(-1)!,mode==='touchTwo'?gap:undefined);
    return [circle(o,r)];
  }
  if(mode==='touchCircle'){
    const [o,u]=e.points;
    if(!isLinear(e)&&distance(o,b)<eps)throw Error('Центры не должны совпадать');
    const r=isLinear(e)?Math.abs(dot(delta(o,b),unit(normal(o,u)))):
      (dot(delta(o,a),delta(o,b))>=0?Math.abs(distance(o,u)-distance(o,b)):distance(o,u)+distance(o,b));
    return [circle(b,r)];
  }
  if(mode==='circleOn'){
    const o=at(e,parameter(e,a));return [circle(o,distance(o,b))];
  }
  if(mode==='guideTouch'||mode==='tangentAt'){
    const q=at(e,parameter(e,a)),n=normal(e.points[0],q);
    return [line(q,polar(q,b?dot(delta(q,b),unit(n)):1,n))];
  }
  if(mode==='guideNormal'||mode==='guideParallel'){
    const [x,y]=e.points;
    return [line(b,polar(b,1,mode==='guideNormal'?normal(x,y):angle(x,y)))];
  }
  if(mode==='arcTangent'){
    const [x,y]=e.points,q=distance(x,a)<distance(y,a)?x:y;
    const n=unit(normal(x,y)),v=delta(q,b);
    const k=2*dot(v,n);
    if(Math.abs(k)<eps)throw Error('Конец дуги должен лежать вне прямой');
    const o=polar(q,dot(v,v)/k,normal(x,y));
    return [turn(angle(o,q),angle(o,b))<=Math.PI?arc(o,q,b):arc(o,b,q)];
  }
  if(distance(a,b)<eps)throw Error('Укажите разные точки');
  if(mode==='arcEnds')return [arc(midpoint(a,b),a,b)];
  if(mode==='slot'||mode==='multiLine'){
    const n=normal(a,b),r=Math.abs(dot(delta(a,c),unit(n)));
    const x=polar(a,r,n),y=polar(b,r,n),z=polar(b,-r,n),w=polar(a,-r,n);
    if(r<eps)throw Error('Укажите точку вне оси');
    return [line(x,y),line(w,z),...(mode==='slot'?[arc(a,x,w),arc(b,z,y)]:[])];
  }
  if(mode==='arcSlot'){
    const r=distance(a,b),w=Math.abs(distance(a,d)-r),t=angle(a,b),s=angle(a,c);
    if(distance(a,c)<eps||w>=r||w<eps||turn(t,s)<eps||turn(t,s)>Math.PI&&distance(b,polar(a,r,s))<=2*w)
      throw Error('Проверьте радиус, ширину и угол паза');
    const x=polar(a,r+w,t),y=polar(a,r+w,s),z=polar(a,r-w,s),v=polar(a,r-w,t);
    return [arc(a,x,y),arc(a,v,z),arc(b,v,x),arc(polar(a,r,s),y,z)];
  }
  // Sample cubic Hermite and Bernstein bases to editable polyline vertices.
  const path:Point[]=[];
  for(let i=0;i<=96;i++){
    const t=i/96,u=1-t;
    const coord=(k:number)=>{
      if(mode==='conic')return u*u*a[k]+2*u*t*b[k]+t*t*c[k];
      if(mode==='bezier')return u**3*a[k]+3*u*u*t*b[k]+3*u*t*t*c[k]+t**3*d[k];
      const j=Math.min(2,Math.floor(t*3)),v=t*3-j;
      const x=points[j][k],y=points[j+1][k];
      const l=(y-points[Math.max(0,j-1)][k])/2,r=(points[Math.min(3,j+2)][k]-x)/2;
      return x+(y-x)*v*v*(3-2*v)+v*(1-v)*((1-v)*l-v*r);
    };
    path.push([coord(0),coord(1)]);
  }
  return [{type:'polyline',style:'main',points:path}];
}
