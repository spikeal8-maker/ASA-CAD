import type {CircularEdge} from './render';
import {byLength} from './patternMetric';
import {cross,dot,minus,pathStep,plus,times,unit,type V3} from './spatial';

export type ImportedArc={u:V3;v:V3;sweep:number};
const length=(v:V3)=>Math.hypot(...v);

/** Match a projected chain against the kernel's actual analytic edges. Don't
 * promote an arbitrary regular polygon to a circle from just its vertices. */
export function circleFor(points:V3[],circles?:CircularEdge[]){
  if(!circles?.length||points.length<3)return;
  return circles.find(c=>{
    const d=Math.max(1e-5,c.radius*1e-6);
    const center:V3=[...c.center],normal:V3=[...c.normal];
    if(!points.every(p=>{
      const v=minus(p,center);
      return Math.abs(length(v)-c.radius)<d&&Math.abs(dot(v,normal))<d;
    }))return false;
    let angle=0;
    for(let i=1;i<points.length;i++){
      const a=minus(points[i-1],center),b=minus(points[i],center);
      angle+=Math.atan2(dot(normal,cross(a,b)),dot(a,b));
    }
    return Math.abs(Math.abs(angle)-c.sweep)<1e-5;
  });
}

/** Store a circle's two semiaxes in the unscaled body coordinate frame.
 * A later non-uniform stretch converts the arc into an ellipse. */
export function importArc(c:CircularEdge,points:V3[],local:(p:V3)=>V3):ImportedArc{
  const a=minus(points[0],[...c.center]);
  const normal:V3=[...c.normal];
  const radial=unit(minus(a,times(normal,dot(normal,a))));
  const u=times(radial,c.radius);
  const sign=dot(cross(u,minus(points[1],[...c.center])),normal)<0?-1:1;
  return {u:local(u),v:local(times(cross(normal,u),sign)),sweep:c.sweep};
}

export function arcOffsets(arc:ImportedArc,world:(p:V3)=>V3,reverse:boolean,count:number,spacing?:number){
  const valid=(v:V3)=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7);
  const sweep=arc?.sweep;
  if(!arc||!valid(arc.u)||!valid(arc.v)||!Number.isFinite(sweep)||sweep<=0||sweep>Math.PI*2+1e-6)
    throw Error('Проверьте параметры кругового ребра');
  const u=world(arc.u),v=world(arc.v),r=length(u);
  if(r<1e-8||length(cross(u,v))<1e-12||Math.max(...u.map(Math.abs),...v.map(Math.abs))>1e7)
    throw Error('Вырожденное круговое ребро');
  const evalPoint=(t:number)=>{
    const a=sweep*(reverse?1-t:t);
    return plus(times(u,Math.cos(a)),times(v,Math.sin(a)));
  };
  const path=Math.abs(length(v)-r)<1e-8&&Math.abs(dot(u,v))<1e-8?
    {at:evalPoint,size:sweep*r}:byLength(evalPoint);
  const step=pathStep(path.size,Math.abs(sweep-2*Math.PI)<1e-6,count,spacing);
  const start=evalPoint(0);
  return Array.from({length:count-1},(_,i)=>minus([...path.at(step*(i+1)/path.size)],start));
}
