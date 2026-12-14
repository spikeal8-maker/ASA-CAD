import type {CadDraftId} from './ids';
import {distance,type DraftEntity as E,type Point} from './drafting';
import {evaluator,curveShape,type CurvePlan} from './curvePlan';
import {delta,dot,isLinear,parameter,at,radius} from './curveBase';

export type Clip={id:CadDraftId;index:number;count:number;start:boolean};
type Objects=Map<CadDraftId,E>;
function roots(plan:CurvePlan,e:E){
  if(!isLinear(e)&&e.type!=='circle'&&e.type!=='arc')return [];
  const f=evaluator(plan),[a,b]=e.points,dir=delta(a,b);
  const residual=(t:number)=>{
    const p=f(t);
    if(!isLinear(e))return distance(p,a)-radius(e);
    const v=delta(a,p);
    return (v[0]*dir[1]-v[1]*dir[0])/Math.hypot(...dir);
  };
  const out:number[]=[];
  // Bracket transversal intersections on the underlying parameter, then
  // refine without using the display polyline as a cutting boundary.
  let lo=plan.lo,y=residual(lo);
  for(let i=1;i<=256;i++){
    const hi=plan.lo+(plan.hi-plan.lo)*i/256,z=residual(hi);
    if(z===0)continue;
    if(z*y<0){
      let l=lo,r=hi;
      for(let j=0;j<46;j++){
        const m=(l+r)/2;
        if(residual(m)*y>0)l=m;else r=m;
      }
      const t=(l+r)/2,p=f(t);
      if(distance(p,at(e,parameter(e,p)))<1e-6&&t>plan.lo+1e-7&&t<plan.hi-1e-7)out.push(t);
    }
    lo=hi;y=z;
  }
  return out;
}
function attach(plan:CurvePlan,map:Objects){
  const controls=plan.controls.slice();
  for(const [id,index,sign] of [[plan.entry,0,1],[plan.exit,controls.length-1,-1]] as const){
    if(!id)continue;
    const line=map.get(id);
    if(!line||line.type!=='line'||controls.length<4||plan.mode.startsWith('ellipse'))throw Error('Для касания нужен отрезок и сплайн с четырьмя или пятью точками');
    const [a,b]=line.points,q=index+sign,p=sign===1?b:a;
    const factor=sign*distance(controls[index],controls[q])/distance(a,b);
    controls[index]=p;controls[q]=[p[0]+factor*(b[0]-a[0]),p[1]+factor*(b[1]-a[1])];
  }
  return {...plan,controls};
}
export function clipAt(input:CurvePlan,map:Objects,p:Point){
  const plan=attach(input,map);
  if(plan.clip)throw Error('Сначала снимите предыдущее усечение в ƒx → Построения');
  const hits=[...map.values()].flatMap(e=>{
    const values=roots(plan,e);
    return values.map((t,index)=>({id:e.id,index,count:values.length,t}));
  }).sort((a,b)=>a.t-b.t);
  if(!hits.length)throw Error('Нет пересечения с отрезком, дугой или окружностью');
  const path=curveShape(plan).points;
  let best=Infinity,position=0;
  for(let i=1;i<path.length;i++){
    const v=delta(path[i-1],path[i]),q=delta(path[i-1],p);
    const t=Math.max(0,Math.min(1,dot(q,v)/dot(v,v)));
    const d=Math.hypot(q[0]-t*v[0],q[1]-t*v[1]);
    if(d<best){best=d;position=(i-1+t)/(path.length-1);}
  }
  const start=position<.5;
  const h=start?hits[0]:hits.at(-1)!;
  if(hits.some(v=>v!==h&&Math.abs(v.t-h.t)<1e-7))throw Error('Неоднозначная граница усечения');
  const {id,index,count}=h;
  return {...input,clip:{id,index,count,start}};
}
export function linkedCurve(input:CurvePlan,map:Objects){
  const plan=attach(input,map),clip=plan.clip;
  if(!clip)return curveShape(plan);
  const edge=map.get(clip.id);
  const hits=edge&&roots(plan,edge);
  if(!hits||hits.length!==clip.count||hits[clip.index]===undefined)
    throw Error('Изменилось число пересечений сплайна. Проверьте границу усечения.');
  return curveShape({...plan,[clip.start?'lo':'hi']:hits[clip.index]});
}