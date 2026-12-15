import type { DraftEntity, Point } from '../contracts/drafting';
import { boreSection } from '../contracts/hiddenBore';

export type BoreTrace={points:Point[];ids:string[];branched:boolean;bottom?:'sphere'|'cone';coneAngle?:number};
const key=([x,y]:Point)=>Math.round(x*1e5)+','+Math.round(y*1e5);

/** A hidden cylinder may be a polyline or individual dashed segments.
 * At a branch do not invent a continuation. A semicircle must face into the bore. */
export function boreTraces(list:readonly DraftEntity[]){
  const result:BoreTrace[]=[],lines:DraftEntity[]=[],arcs:DraftEntity[]=[];
  // Degree of every endpoint, including both ends of a dashed arc and
  // both incident edges at each interior vertex of a polyline.
  const degree=new Map<string,number>();
  for(const g of list){
    if(g.style!=='dashed'||!['line','arc','polyline'].includes(g.type))continue;
    const points=g.type==='arc'?g.points.slice(1):g.points;
    points.forEach((p,i)=>{
      const k=key(p);
      degree.set(k,(degree.get(k)??0)+(i&&i<points.length-1?2:1));
    });
  }
  function add(p:Point[],ids:string[],sphere=false){
    const section=boreSection(p);
    if(!section)return;
    const points=[p[0],p[1],p.at(-2)!,p.at(-1)!];
    const {coneAngle}=section;
    const branched=p.slice(1,-1).some(q=>(degree.get(key(q))??0)>2);
    result.push({points,ids:ids.sort(),branched,...(sphere?{bottom:'sphere'}:coneAngle?{bottom:'cone',coneAngle}:{})});
  }
  for(const g of list){
    if(g.style!=='dashed')continue;
    if(g.type==='polyline')add(g.points,[g.id]);
    if(g.type==='line')lines.push(g);
    if(g.type==='arc')arcs.push(g);
  }
  const ends=new Map<string,DraftEntity[]>();
  for(const g of lines)for(const p of g.points){
    const k=key(p);
    if(!ends.has(k))ends.set(k,[]);
    ends.get(k)!.push(g);
  }
  function next(p:Point,except?:DraftEntity){
    const neighbors=ends.get(key(p));
    if(!neighbors)return;
    const line=neighbors.length===(except?2:1)?neighbors.find(l=>l!==except):
      neighbors.find(l=>l!==except&&l.points.some(q=>key(q)!==key(p)&&
        (Math.abs(q[0]-p[0])<1e-5||Math.abs(q[1]-p[1])<1e-5)));
    const end=line?.points.find(q=>key(q)!==key(p));
    if(line&&end)return {line,end};
  }
  for(const line of lines){
    const [b,c]=line.points,a=next(b,line),d=next(c,line);
    if(a&&d&&a.line!==d.line)add([a.end,b,c,d.end],[a.line.id,line.id,d.line.id]);
    for(const [shoulder,apex] of [[b,c],[c,b]]){
      const wall=next(shoulder,line),slope=next(apex,line);
      if(!wall||!slope||slope.line.id<=line.id)continue;
      const far=next(slope.end,slope.line);
      if(far&&far.line!==wall.line)add([wall.end,shoulder,apex,slope.end,far.end],
        [wall.line.id,line.id,slope.line.id,far.line.id]);
    }
  }
  for(const arc of arcs){
    const [center,b,c]=arc.points,a=next(b),d=next(c);
    if(!a||!d||a.line===d.line||Math.hypot((b[0]+c[0])/2-center[0],(b[1]+c[1])/2-center[1])>=1e-5)continue;
    const inward=(b[0]-center[0])*(b[1]-a.end[1])-(b[1]-center[1])*(b[0]-a.end[0]);
    if(inward>0)add([a.end,b,c,d.end],[a.line.id,arc.id,d.line.id],true);
  }
  return result;
}