import type {CadPoint2 as P,CadSketch,CadSketchLineEntity} from '../../contracts/sketch';
import type {CadPartDocument} from '../../contracts/document';
import {curvesOf} from '../../application/LegacyCurveControls';
import {profileNets} from '../../application/ProfileNets';
import {patternCopyIds} from '../../contracts/sketchPatterns';
import type {ChangeInput} from '../../contracts/sketchChanges';
import {dist,eps,polar} from '../../application/SketchShapeMath';
import {profileSources} from '../../application/commands/StretchRoundProfile';
import {roundBounds} from './roundEdit';

export const profileLine=(e:CadSketch['entities'][number]):e is CadSketchLineEntity=>e.type==='line'&&!e.data.construction;
const close=(a:P,b:P)=>dist(a,b)<=eps;

/** Each endpoint belongs to its vertex and its two coordinate chains.
 * For example, dragging one corner of a rectangle adjusts its neighbours
 * along the axes constrained by the horizontal and vertical relations. */
export function profileNodes(part:CadPartDocument,s:CadSketch){
  const curves=curvesOf(s,part);
  const nets=profileNets({...s,curves});
  const bounds=roundBounds(s.entities);
  const driven=patternCopyIds(s);
  for(const c of curves)for(const id of c.outputs)driven.add(id);
  for(const p of s.projections??[])for(const id of p.outputs)driven.add(id);
  const links=part.constraints.filter(c=>s.constraintIds.includes(c.id));
  const points:P[]=[],held=new Set<number>();
  const index=(p:P)=>{
    const i=points.findIndex(q=>close(p,q));
    return i<0?points.push(p)-1:i;
  };
  const lines=s.entities.filter(profileLine).map(e=>{
    const a=index(e.data.from),b=index(e.data.to);
    if(driven.has(e.id)||links.some(c=>c.type==='fixed'&&c.entityIds.includes(e.id))){held.add(a);held.add(b);}
    return {e,a,b};
  });
  for(const e of s.entities)if(e.type==='arc'&&!e.data.construction){
    for(const angle of [e.data.startAngle,e.data.endAngle]){
      const p=polar(e.data.center,e.data.radius,angle);
      held.add(points.findIndex(q=>close(p,q)));
    }
  }
  const axes=[0,1].map(axis=>{
    const ids=new Set(links.filter(c=>c.type===(axis?'horizontal':'vertical')).map(c=>c.entityIds[0]));
    const group=points.map((_,i)=>i);
    for(const {e,a,b} of lines)if(ids.has(e.id)){
      const old=group[b];
      for(let i=0;i<group.length;i++)if(group[i]===old)group[i]=group[a];
    }
    const blocked=new Set([...held].map(i=>group[i]));
    return {group,locked:(i:number)=>blocked.has(group[i])};
  });
  const drag=(current:P[],at:number,next:P):P[]=>current.map((p,i)=>{
    const xy:[number,number]=[...p];
    for(const [k,axis] of axes.entries())
      if(axis.group[i]===axis.group[at]&&!axis.locked(at))xy[k]=next[k];
    return xy;
  });
  function input(now:P[]):ChangeInput{
    const vertices=points.flatMap((from,i)=>close(from,now[i])?[]:[{from,to:now[i]}]);
    if(!vertices.length)throw Error('Переместите вершину профиля');
    const ids=new Set(lines.filter(({a,b})=>!close(points[a],now[a])||!close(points[b],now[b])).map(({e})=>e.id));
    let n=0;
    while(n!==ids.size){
      n=ids.size;
      for(const c of links)if(c.entityIds.some(id=>ids.has(id)))for(const id of c.entityIds)ids.add(id);
    }
    if([...ids].some(id=>driven.has(id)))throw Error('Вершина зависит от проекции, кривой или массива. Измените источник.');
    return {mode:'sketch.stretch',sketchId:s.id,entityIds:[...ids],values:{},picks:[],copy:false,anchor:points[0],vertices};
  }
  function frame(vertices:P[]){
    const min=(i:number)=>Math.min(...vertices.map(p=>p[i])),max=(i:number)=>Math.max(...vertices.map(p=>p[i]));
    const w=Math.max(1,max(0)-min(0)),h=Math.max(1,max(1)-min(1)),pad=Math.max(w,h)*.15;
    const view=[min(0)-pad,-max(1)-pad,w+2*pad,h+2*pad].join(' ');
    return {view,span:Math.max(w,h)+pad*2};
  }
  const segments=lines.filter(({e})=>!nets.has(e.id));
  const vertices=[...new Set(segments.flatMap(({a,b})=>[a,b]))];
  return {curves,nets,bounds,vertices,points,lines:segments,axes,drag,input,frame,solved:s,rounds:profileSources(s)};
}
