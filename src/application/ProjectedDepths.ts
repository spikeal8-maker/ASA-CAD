import { hiddenBore } from '../contracts/hiddenBore';
import type { DraftEntity, Point } from '../contracts/drafting';
import type { DrawingLoop } from './DrawingContours';
import type { DrawingCuts, SurfaceCut } from './DrawingCuts';
import { loopBox } from './DrawingSolid';
import type { FaceView, ProjectionSet } from './ProjectionSolid';

const axes={top:'xy',front:'xz',left:'yz'} as const;
const close=(a:number,b:number)=>Math.abs(a-b)<1e-5;
type Trace={points:Point[];ids:string[]};
type Slot={view:FaceView;outer:DrawingLoop;holes:DrawingLoop[]};

/** A flat-bottom hidden bore is either a four-point U or three separate
 * dashed lines. A junction with multiple continuations is never guessed. */
function traces(list:readonly DraftEntity[]){
  const result:Trace[]=[],lines:DraftEntity[]=[];
  for(const g of list){
    if(g.style!=='dashed')continue;
    if(hiddenBore(g))result.push({ids:[g.id],points:g.points});
    if(g.type==='line')lines.push(g);
  }
  const ends=new Map<string,DraftEntity[]>();
  const key=([x,y]:Point)=>Math.round(x*1e5)+','+Math.round(y*1e5);
  for(const g of lines)for(const p of g.points){
    const k=key(p);
    if(!ends.has(k))ends.set(k,[]);
    ends.get(k)!.push(g);
  }
  for(const bottom of lines){
    const [b,c]=bottom.points;
    function wall(p:Point){
      const neighbors=ends.get(key(p))!;
      if(neighbors.length!==2)return;
      const line=neighbors.find(l=>l!==bottom);
      const end=line?.points.find(q=>key(q)!==key(p));
      if(line&&end)return {id:line.id,end};
    }
    const a=wall(b),d=wall(c);
    if(a&&d&&a.id!==d.id)result.push({ids:[a.id,bottom.id,d.id].sort(),points:[a.end,b,c,d.end]});
  }
  return result;
}

function relative(s:Slot,axis:string){
  const k=axes[s.view].indexOf(axis),b=loopBox(s.outer);
  const mid=k===0?b.x+b.width/2:b.y+b.height/2;
  const sign=s.view==='left'&&k===0?-1:1;
  return (p:Point)=>sign*(p[k]-mid);
}

/** Compare in world millimetres. On the left view the horizontal axis is -Y.
 * Only accept a rim on one straight silhouette edge and the same projected
 * diameter, position and depth on both walls. */
function detect(face:Slot,other:Slot,paths:Trace[],add:(h:DrawingLoop,c:SurfaceCut)=>void){
  const shared=[...axes[face.view]].find(a=>axes[other.view].includes(a))!;
  const normal=[...axes[other.view]].find(a=>a!==shared)!;
  const center=relative(face,shared),u=relative(other,shared),v=relative(other,normal);
  for(const {points:[a,b,c,d],ids} of paths){
    const rim=v(a),bottom=v(b),l=Math.min(u(a),u(d)),r=Math.max(u(a),u(d));
    if(!close(rim,v(d))||!close(bottom,v(c))||!close(u(a),u(b))||!close(u(c),u(d))||
        close(l,r)||close(rim,bottom))continue;
    if(!other.outer.entities.some(e=>e.type==='line'&&close(v(e.data.from),rim)&&close(v(e.data.to),rim)&&
      Math.min(u(e.data.from),u(e.data.to))<=l+1e-5&&Math.max(u(e.data.from),u(e.data.to))>=r-1e-5))continue;
    for(const hole of face.holes){
      const circle=hole.entities[0];
      if(circle.type!=='circle'||!close(circle.data.diameter,r-l)||!close(center(circle.data.center),(l+r)/2))continue;
      add(hole,{entrySide:rim>bottom?'max':'min',depth:Math.abs(rim-bottom),trace:{view:other.view,ids,rim}});
    }
  }
}

export function projectedDepths(views:ProjectionSet,list:readonly DraftEntity[],ambiguous?:Set<DrawingLoop>){
  const slots=Object.entries(views).map(([v,p]):Slot=>({view:v as FaceView,...p}));
  const paths=traces(list),matches=new Map<DrawingLoop,SurfaceCut[]>(),uses=new Map<string,number>();
  const key=(cut:SurfaceCut)=>JSON.stringify(cut.trace!.ids);
  for(const face of slots)for(const other of slots)if(face!==other)detect(face,other,paths,(hole,cut)=>{
    matches.set(hole,[...matches.get(hole)??[],cut]);
    uses.set(key(cut),(uses.get(key(cut))??0)+1);
  });
  const result=new Map<DrawingLoop,SurfaceCut>();
  for(const [h,cuts] of matches){
    if(cuts.length===1&&uses.get(key(cuts[0]))===1)result.set(h,cuts[0]);
    else ambiguous?.add(h);
  }
  return result;
}

export function sameTrace(old:SurfaceCut,current?:SurfaceCut){
  return old.trace&&current?.trace&&old.trace.view===current.trace.view&&
    JSON.stringify(old.trace.ids)===JSON.stringify(current.trace.ids);
}

export function resolveDepths(views:ProjectionSet,cuts:DrawingCuts,list:readonly DraftEntity[]){
  if(![...cuts.values()].some(c=>c.trace))return cuts;
  const candidates=projectedDepths(views,list),next=new Map(cuts);
  for(const [h,cut] of cuts)if(cut.trace){
    const match=candidates.get(h);
    if(!match||!sameTrace(cut,match))throw Error('Штриховой контур глубины изменён или неоднозначен. Проверьте отверстие и соседний вид.');
    next.set(h,match);
  }
  return next;
}
