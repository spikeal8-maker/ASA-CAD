import type {CadDraftId} from './ids';
import {distance,type DraftEntity as E,type DraftGeometry as G,type Point} from './drafting';
import {at,delta,dot,eps,isLinear,parameter,radius,turn,vertices} from './curveBase';
import {crossings} from './curveBoundaries';
import {angle} from './drafting';
import {closed} from './curvePairs';
import {roots,ellipseHits,type Profiles} from './curveClip';
import {evaluator} from './curvePlan';

type Bound={exact?:true;id:CadDraftId;index:number;count:number};
export type TrimPlan={kind:'trim';source:E;limits:[number,number];left?:Bound;right?:Bound;offset:number};

function hits(source:E,other:E,curves:Profiles,exact=true){
  const p=exact&&curves.get(other.id);
  if(p){
    if(closed(p)&&source.type==='circle')return ellipseHits(p,source).map(hit=>hit.u);
    const f=evaluator(p),params=roots(p,source,true).map(t=>parameter(source,f(t)));
    if(source.type==='circle')return params;
    return params.filter(t=>t>eps&&t<1-eps).sort((a,b)=>a-b);
  }
  const points=crossings(source,[other]);
  if(source.type!=='circle')return points.map(q=>parameter(source,q)).filter(t=>t>eps&&t<1-eps).sort((a,b)=>a-b);
  // A circle has no distinguished first hit. Order by position along the
  // cutter, or signed side of the centre line for two circular curves.
  function order(q:Point){
    const [a,b]=other.points;
    if(isLinear(other))return dot(delta(a,b),delta(a,q));
    if(other.type==='circle'||other.type==='arc'){
      const [x,y]=delta(source.points[0],a),[u,v]=delta(a,q);
      return x*v-y*u;
    }
    const v=vertices(other);
    for(let i=1;i<v.length;i++){
      const n=distance(v[i-1],v[i]),t=distance(v[i-1],q);
      if(n>eps&&Math.abs(t+distance(q,v[i])-n)<eps)return i+t/n;
    }
    throw Error('Неоднозначная граница усечения');
  }
  return points.sort((a,b)=>order(a)-order(b)).map(q=>parameter(source,q));
}
export function trimAt(source:E,p:Point,others:E[],last?:Point,curves:Profiles=new Map()):TrimPlan{
  const k=parameter(source,p);
  const plan:TrimPlan={kind:'trim',source,limits:[0,1],offset:0};
  if(last){
    const t=parameter(source,last);
    if(Math.min(t,k)<eps||Math.max(t,k)>1-eps||Math.abs(k-t)<eps)throw Error('Нужны два разных внутренних предела');
    return {...plan,limits:[Math.min(t,k),Math.max(t,k)]};
  }
  const all=others.flatMap(o=>{
    if(o.id===source.id)return [];
    const ps=hits(source,o,curves);
    return ps.map((t,index)=>({t,ref:{id:o.id,index,count:ps.length,...(curves.has(o.id)?{exact:true as const}:{})}}));
  }).sort((a,b)=>a.t-b.t);
  if(!all.length)throw Error('Нет пересечений внутри кривой');
  const bound=(x:typeof all[number])=>{
    if(all.some(y=>x!==y&&Math.abs(x.t-y.t)<eps))throw Error('Неоднозначная граница. Скройте лишний слой.');
    return x.ref;
  };
  {
    const circle=source.type==='circle';
    if(circle&&all.length<2)throw Error('Нужны две границы окружности');
    const left=all.filter(x=>x.t<=k).at(-1)??(circle?all.at(-1):undefined);
    const right=all.find(x=>x.t>k)??(circle?all[0]:undefined);
    if(left)plan.left=bound(left);if(right)plan.right=bound(right);
  }
  return plan;
}
export function trimShape(s:TrimPlan,byId:Map<CadDraftId,E>,curves:Profiles=new Map()):G[]{
  const {source:e,left,right,offset}=s;
  function resolve(bound:Bound){
    const other=byId.get(bound.id);
    if(bound.exact&&!curves.has(bound.id))throw Error('Граница усечения должна сохранять параметры кривой');
    const ps=other&&hits(e,other,curves,!!bound.exact);
    if(!ps||ps.length!==bound.count||ps[bound.index]===undefined)
      throw Error('Граница усечения потеряна или изменилось число пересечений');
    return ps[bound.index];
  }
  const [o,a,b]=e.points;
  const length=isLinear(e)?distance(o,a):radius(e)*(b?turn(angle(o,a),angle(o,b)):2*Math.PI);
  const h=offset/length;
  const lo=left?resolve(left)-h:s.limits[0],hi=right?resolve(right)+h:s.limits[1];
  if(![lo,hi,h].every(Number.isFinite)||(!isLinear(e)&&e.type!=='arc'&&e.type!=='circle'))
    throw Error('Проверьте параметры усечения');
  const piece=(x:number,y:number):G=>isLinear(e)?{type:e.type,style:e.style,points:[at(e,x),at(e,y)]}:
    {type:'arc',style:e.style,points:[o,at(e,x),at(e,y)]};
  if(e.type==='circle'){
    const span=((lo-hi+1)%1);
    if(!left||!right||span<=eps||span>=1-eps||span+2*h>=1||span+2*h<=0)
      throw Error('Смещение выходит за пределы дуги');
    return [piece(hi,lo)];
  }
  if(lo<0||hi>1||lo+eps>=hi||left&&lo<eps||right&&hi>1-eps)
    throw Error('Усечение выходит за пределы кривой');
  const parts=[...(lo>eps?[piece(0,lo)]:[]),...(hi<1-eps?[piece(hi,1)]:[])];
  if(!parts.length)throw Error('Усечение удалит всю кривую');
  return parts;
}