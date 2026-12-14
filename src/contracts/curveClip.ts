import type {CadDraftId} from './ids';
import {distance,type DraftEntity as E,type Point} from './drafting';
import {evaluator,curveShape,type CurvePlan} from './curvePlan';
import {delta,dot,isLinear,parameter,at,radius} from './curveBase';

import {closed,pairRoots} from './curvePairs';
export type Profiles=Map<CadDraftId,CurvePlan>;
export type Clip={side?:number;id:CadDraftId;index:number;count:number;start:boolean};
type Objects=Map<CadDraftId,E>;
export function roots(plan:CurvePlan,e:E,ends=false){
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
      if(distance(p,at(e,parameter(e,p)))<1e-6&&(ends||t>plan.lo+1e-7&&t<plan.hi-1e-7))out.push(t);
    }
    lo=hi;y=z;
  }
  if(ends)for(const t of [plan.lo,plan.hi]){
    const p=f(t);
    if(Math.abs(residual(t))<1e-7&&distance(p,at(e,parameter(e,p)))<1e-6&&
      !out.some(u=>distance(f(u),p)<1e-7))out.push(t);
  }
  return out.sort((a,b)=>a-b);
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
// A full ellipse has no distinguished first hit. For two roots distinguish
// entering and leaving the cutter even when either root crosses the seam.
export function ellipseHits(plan:CurvePlan,e:E){
  const f=evaluator(plan);
  const residual=(t:number)=>{
    const point=f(t),[a,b]=e.points;
    if(!isLinear(e))return distance(point,a)-radius(e);
    const v=delta(a,point),d=delta(a,b);
    return v[0]*d[1]-v[1]*d[0];
  };
  const out=roots(plan,e,true).map(t=>t>1-1e-9?0:t).map(t=>({
    t,u:parameter(e,f(t)),side:Math.sign(residual(t+1e-6)-residual(t-1e-6))
  }));
  if(e.type==='circle'&&out.length>2)throw Error('Для замкнутых границ с несколькими парами пересечений выберите участок дуги.');
  return out.sort((a,b)=>a.side-b.side||a.u-b.u);
}
function intersections(plan:CurvePlan,edge:E,others:Profiles,periodic=false){
  const q=others.get(edge.id);
  if(q){
    const hits=pairRoots(plan,q);
    if(!periodic)return hits;
    if(closed(q)&&hits.length>2)throw Error('Выберите дугу вместо двух замкнутых кривых с несколькими парами пересечений.');
    return hits.sort((a,b)=>a.side-b.side||a.u-b.u);
  }
  if(periodic)return ellipseHits(plan,edge);
  return roots(plan,edge).map(t=>({t,side:undefined}));
}
export function effective(input:CurvePlan,map:Objects,others:Profiles){
  const plan=attach(input,map);
  let {lo,hi}=plan;
  if(plan.loop&&(!closed(plan)||!plan.clip||!plan.secondClip||plan.gap))
    throw Error('Для усечения полного эллипса нужны обе границы');
  if(plan.secondClip&&(!plan.clip||plan.clip.start===plan.secondClip.start))throw Error('Проверьте стороны усечения');
  for(const clip of [plan.clip,plan.secondClip]){
    if(!clip)continue;
    const edge=map.get(clip.id);
    const hits=edge&&intersections(plan,edge,others,plan.loop),hit=hits?.[clip.index];
    if(!hit||!hits||hits.length!==clip.count||hit.side!==clip.side||typeof clip.start!=='boolean'||
      hits.some(v=>v!==hit&&Math.abs(v.t-hit.t)<1e-7))
      throw Error('Изменились пересечения или потеряна граница усечения кривой.');
    if(clip.start)lo=hit.t;else hi=hit.t;
  }
  if(plan.loop&&hi<lo)hi+=1;
  if(!(hi-lo>1e-8)||plan.loop&&hi-lo>1-1e-8)throw Error('Границы усечения пересеклись');
  return {...plan,lo,hi};
}
export function segments(input:CurvePlan,map:Objects,others:Profiles){
  if(!input.gap)return [effective(input,map,others)];
  if(!input.clip||!input.secondClip||input.clip.start||!input.secondClip.start)throw Error('Проверьте границы выреза');
  const parts=[input.clip,input.secondClip].map(clip=>effective({...input,clip,gap:undefined,secondClip:undefined},map,others));
  if(parts[0].hi+1e-7>=parts[1].lo)throw Error('Границы выреза пересеклись');
  return parts;
}
export function clipAt(input:CurvePlan,map:Objects,p:Point,others:Profiles=new Map(),self?:CadDraftId){
  if(input.secondClip)throw Error('Две границы уже заданы. Снимите усечение в ƒx → Построения.');
  const plan=attach(input,map),visible=effective(input,map,others);
  const periodic=closed(visible);
  const hits=[...map.values()].flatMap(e=>{
    if(e.id===self)return [];
    const values=intersections(plan,e,others,periodic);
    return values.map(({t,side},index)=>({id:e.id,index,count:values.length,t,side}));
  }).filter(h=>periodic||h.t>visible.lo+1e-7&&h.t<visible.hi-1e-7).sort((a,b)=>a.t-b.t);
  if(!hits.length)throw Error('Нет однозначного пересечения внутри кривой');
  const path=curveShape(visible).points;
  let best=Infinity,position=0;
  for(let i=1;i<path.length;i++){
    const v=delta(path[i-1],path[i]),q=delta(path[i-1],p);
    const t=Math.max(0,Math.min(1,dot(q,v)/dot(v,v)));
    const d=Math.hypot(q[0]-t*v[0],q[1]-t*v[1]);
    if(d<best){best=d;position=visible.lo+(visible.hi-visible.lo)*(i-1+t)/(path.length-1);}
  }
  function boundary(h:typeof hits[number],start:boolean){
    if(hits.some(v=>v!==h&&Math.abs(v.t-h.t)<1e-7))throw Error('Неоднозначная граница усечения');
    const {id,index,count,side}=h;
    return {id,index,count,start,...(side===undefined?{}:{side})};
  }
  const left=hits.filter(h=>h.t<position).at(-1),right=hits.find(h=>h.t>=position);
  if(periodic){
    if(hits.length<2)throw Error('Нужны два пересечения эллипса');
    return {...input,loop:true,clip:boundary(right??hits[0],true),secondClip:boundary(left??hits.at(-1)!,false)};
  }
  if(left&&right){
    if(input.clip)throw Error('Сначала снимите предыдущее усечение');
    return {...input,gap:true,clip:boundary(left,false),secondClip:boundary(right,true)};
  }
  const start=!left;
  if(input.clip?.start===start)throw Error('Этот конец уже усечён. Сначала снимите его границу.');
  const clip=boundary((left??right)!,start);
  return input.clip?{...input,secondClip:clip}:{...input,clip};
}
