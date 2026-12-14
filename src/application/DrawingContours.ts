import { angle, distance, polar, type DraftEntity, type Point } from '../contracts/drafting';
import { tau, turn, vertices } from '../contracts/curveBase';
import { createCadId, type CadSketchEntityId, type CadSketchId } from '../contracts/ids';
import type { CadSketch, CadSketchEntity } from '../contracts/sketch';
import { analyzeSketchProfile, profileLoopRelation, type CadProfileLoop } from './SketchProfile';

type Edge = { a:number; b:number; entity:CadSketchEntity; source?:DraftEntity };
export type DrawingLoop = { loop:CadProfileLoop; entities:CadSketchEntity[]; sources:Set<DraftEntity>; bridges:number };
export const profileSketch=(entities:CadSketchEntity[]):CadSketch=>({
  id:createCadId<CadSketchId>('sketch'),name:'Эскиз 1',support:'XY',entities,constraintIds:[],dimensionIds:[]
});
const id=()=>createCadId<CadSketchEntityId>('entity');
const line=(from:Point,to:Point):CadSketchEntity=>({id:id(),type:'line',data:{from,to}});
const tolerance=1e-5;

/** Input is the visible geometry of one view, in model mm. Never snap or mutate the drawing. */
export function drawingContours(list:DraftEntity[],includeThin=false,bridge=false) {
  const loops:DrawingLoop[]=[], issues:string[]=[], points:Point[]=[], edges:Edge[]=[];
  const excluded:Point[][]=[], gaps:{from:Point;to:Point;length:number}[]=[];
  let count=0;
  function accept(entities:CadSketchEntity[],sources:Set<DraftEntity>,bridges=0){
    const result=analyzeSketchProfile(profileSketch(entities));
    if(!result.ok){issues.push(result.reason);return;}
    loops.push({loop:result.profile.outer,entities,sources,bridges});
  }
  function node(p:Point){
    const i=points.findIndex(q=>distance(q,p)<=tolerance);
    return i<0?points.push(p)-1:i;
  }
  for(const g of list){
    if(!['circle','ellipse','rectangle','polygon','polyline','line','arc'].includes(g.type)||(g.style!=='main'&&!(includeThin&&['thin','dashed'].includes(g.style))))continue;
    const [a,b,c]=g.points;
    const path=g.type==='ellipse'?Array.from({length:129},(_,i):Point=>[
      a[0]+Math.abs(b[0]-a[0])*Math.cos(tau*i/128),a[1]+Math.abs(b[1]-a[1])*Math.sin(tau*i/128)
    ]):vertices(g);
    // Bound the quadratic profile checks by sampled points, including curved edges.
    count+=g.type==='circle'?64:g.type==='arc'?Math.max(4,Math.ceil(turn(angle(a,b),angle(a,c))*64/tau)):path.length-1;
    if(count>6000)throw Error('Слишком много рёбер. Скройте лишние слои или перенесите один вид на отдельный лист.');
    if(g.type==='circle'){
      accept([{id:id(),type:'circle',data:{center:a,diameter:2*distance(a,b)}}],new Set([g]));
    }else if(g.type==='arc'){
      const radius=distance(a,b),startAngle=turn(0,angle(a,b)),endAngle=startAngle+turn(angle(a,b),angle(a,c));
      edges.push({a:node(b),b:node(polar(a,radius,endAngle)),source:g,
        entity:{id:id(),type:'arc',data:{center:a,radius,startAngle,endAngle}}});
    }else if(path.length>1){
      const parts=path.slice(1).map((p,i)=>line(path[i],p));
      if(distance(path[0],path[path.length-1])<=tolerance)accept(parts,new Set([g]));
      else parts.forEach((entity,i)=>edges.push({a:node(path[i]),b:node(path[i+1]),entity,source:g}));
    }
  }

  const links=points.map(()=>new Set<Edge>());
  function attach(e:Edge){links[e.a].add(e);links[e.b].add(e);}
  function detach(e:Edge){links[e.a].delete(e);links[e.b].delete(e);}
  edges.forEach(attach);
  // Only offer unambiguous pairs of isolated ends. Closing a gap adds a real sketch segment.
  const ends=points.map((_,i)=>i).filter(i=>links[i].size===1);
  const near=new Map(ends.map(i=>[i,ends.filter(j=>i!==j&&distance(points[i],points[j])<=.1)]));
  for(const [a,neighbours] of near){
    const [b]=neighbours;
    if(neighbours.length!==1||a>=b||near.get(b)?.length!==1)continue;
    const from=points[a],to=points[b];
    gaps.push({from,to,length:distance(from,to)});
    if(bridge)attach({a,b,entity:line(from,to)});
  }
  // Peel open branches before extracting cycles. A shared vertex between cycles is ambiguous.
  const queue=links.filter(s=>s.size===1);
  for(const bucket of queue){
    for(const edge of bucket){
      detach(edge);
      const path=[points[edge.a]];
      if(edge.entity.type==='arc'){
        const {center,radius,startAngle,endAngle}=edge.entity.data;
        for(let i=1;i<32;i++)path.push(polar(center,radius,startAngle+(endAngle-startAngle)*i/32));
      }
      excluded.push([...path,points[edge.b]]);
      for(const i of [edge.a,edge.b])if(links[i].size===1)queue.push(links[i]);
    }
  }
  for(const bucket of links){
    if(!bucket.size)continue;
    const group=new Set(bucket);
    for(const edge of group){
      detach(edge);
      for(const i of [edge.a,edge.b])for(const next of links[i])group.add(next);
    }
    const items=[...group];
    accept(items.map(e=>e.entity),new Set(items.flatMap(e=>e.source?[e.source]:[])),items.filter(e=>!e.source).length);
  }
  loops.sort((a,b)=>b.loop.area-a.loop.area);
  return {loops,excluded,issues,gaps};
}

export function interiorLoops(loops:DrawingLoop[],outer:DrawingLoop) {
  const holes:DrawingLoop[]=[],conflicts:DrawingLoop[]=[];
  for(const candidate of loops){
    if(candidate===outer)continue;
    const relation=profileLoopRelation(outer.loop,candidate.loop);
    if(relation==='inside')holes.push(candidate);
    if(relation==='intersect')conflicts.push(candidate);
  }
  return {holes,conflicts};
}
