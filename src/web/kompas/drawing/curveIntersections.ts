import {angle,distance,polar,type Point,type DraftEntity as Entity,type DraftGeometry as G} from '../../../contracts/drafting';
import {delta,dot,isLinear,tau,vertices} from './geometry';
import {at,eps,normal,parameter,radius,turn,unit} from './curveMath';

function sections(e:Entity):Entity[]{
  if(isLinear(e)||e.type==='arc'||e.type==='circle')return [e];
  const v=vertices(e);
  return v.slice(1).map((b,i)=>({...e,type:'line',points:[v[i],b]}));
}
function solve(a:Entity,b:Entity):Point[]{
  const [o,u]=a.points,[p,q]=b.points;
  if(isLinear(a)){
    const dir=angle(o,u);
    if(isLinear(b)){
      const n=unit(normal(p,q)),d=dot(unit(dir),n);
      return Math.abs(d)<eps?[]:[polar(o,dot(delta(o,p),n)/d,dir)];
    }
    const foot=polar(o,dot(delta(o,p),unit(dir)),dir);
    const h=radius(b)**2-distance(foot,p)**2;
    return h< -eps?[]:[-1,1].map(s=>polar(foot,s*Math.sqrt(Math.max(0,h)),dir));
  }
  if(isLinear(b))return solve(b,a);
  const d=distance(o,p),r=radius(a),s=radius(b);
  if(d<eps||d>r+s+eps||d<Math.abs(r-s)-eps)return [];
  const t=Math.acos(Math.max(-1,Math.min(1,(r*r+d*d-s*s)/(2*r*d))));
  return [polar(o,r,angle(o,p)+t),polar(o,r,angle(o,p)-t)];
}
export function crossings(e:Entity,list:Entity[],extend=false){
  const found:Point[]=[];
  const on=(g:Entity,p:Point)=>distance(p,at(g,parameter(g,p)))<eps;
  for(const other of list){
    if(e.id===other.id)continue;
    for(const g of sections(other)){
      for(const p of solve(e,g)){
        if((extend||on(e,p))&&on(g,p)&&!found.some(x=>distance(p,x)<eps))found.push(p);
      }
    }
  }
  return found;
}
export function cutRound(e:Entity,p:Point,list:Entity[],extend:boolean):G[]{
  const [o,a,b]=e.points;
  const u=(q:Point)=>turn(angle(o,a),angle(o,q));
  const end=b?u(b):tau,t=u(p);
  const hits=crossings(e,list,extend).map(u).sort((a,b)=>a-b);
  const pos=(n:number)=>polar(o,radius(e),angle(o,a)+n);
  const arc=(start:number,finish:number):G=>({type:'arc',points:[o,pos(start),pos(finish)],style:e.style,layer:e.layer});
  if(extend){
    const outside=hits.filter(k=>k>end+eps&&k<tau-eps);
    if(!b||!outside.length)throw Error('Нет границы для продления дуги');
    return [distance(a,p)<distance(b,p)?arc(outside.at(-1)!,end):arc(0,outside[0])];
  }
  if(!b){
    if(hits.length<2)throw Error('Нужны два пересечения окружности');
    return [arc(hits.find(x=>x>t)??hits[0],hits.filter(x=>x<=t).at(-1)??hits.at(-1)!)];
  }
  const inside=hits.filter(x=>x>eps&&x<end-eps);
  if(!inside.length)throw Error('Нет пересечений внутри дуги');
  const left=inside.filter(x=>x<t).at(-1),right=inside.find(x=>x>=t);
  return [...(left?[arc(0,left)]:[]),...(right?[arc(right,end)]:[])];
}
