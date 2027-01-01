import type {CadSketch} from '../../contracts/sketch';
import type {CadPartDocument} from '../../contracts/document';
import type {CadProfileLoop} from '../../application/SketchProfile';
import {profileNets} from '../../application/ProfileNets';
import {cross,dot,minus} from '../../application/SketchShapeMath';
import {curveRenderer,isEllipse} from './CurvePath';

type Span={path:string;owner:string;first:boolean;last:boolean};
export type CurveSpans=ReadonlyMap<string,Span>;

/** Ellipse solver chords have equal angles. A rational quadratic quarter
 * does not advance at a constant angular velocity. */
function ellipseParameter(turn:number){
  const q=Math.floor(turn*4),a=turn*4-q;
  const s=Math.sin(a*Math.PI/4),r=Math.sin((1-a)*Math.PI/4);
  return (q+s/(s+r))/4;
}

/** Split only the hit regions, keeping each solver ID as an SVG target at
 * the matching parameter interval. Solver chords aren't separate vertices. */
export function curveSpans(sketch:Readonly<CadSketch>):CurveSpans|undefined{
  if(!sketch.curves?.length)return;
  const spans=new Map<string,Span>();
  let nets;
  try{nets=profileNets(sketch);}
  catch{
    // A drag/solve preview can diverge from the saved controls. In that case
    // present the actual solver preview, never a stale curve over the top.
    return;
  }
  for(const {ids,net} of new Set(nets.values())){
    const render=curveRenderer(net),n=ids.length;
    const at=isEllipse(net)?(i:number)=>ellipseParameter(i/n):(i:number)=>i/n;
    ids.forEach((id,i)=>spans.set(id,{
      path:render(at(i),at(i+1)),owner:ids[0],first:i===0,last:i===n-1,
    }));
  }
  return spans;
}

/** Hide internal b→a solver coincidences, keeping authored constraints. */
export function sketchRelations(doc:CadPartDocument,s:CadSketch,spans?:CurveSpans){
  const ids=new Set(s.constraintIds);
  return doc.constraints.filter(c=>{
    if(!ids.has(c.id))return false;
    if(!spans||c.type!=='coincident')return true;
    const [a,b]=c.data.refs,source=spans.get(a.entityId);
    return !source||source.last||a.point!=='b'||b.point!=='a'||source.owner!==spans.get(b.entityId)?.owner;
  });
}

/** The profile fill traverses edges in loop order, which can run backwards
 * relative to the author's control points. The analyzer orients their nets. */
export function exactLoopPath(edges:NonNullable<CadProfileLoop['exact']>){
  const [x,y]=edges[0].from;
  return 'M '+x+' '+-y+edges.map(e=>{
    if(e.kind==='spline')return curveRenderer(e.net)(0,1,false);
    const to=e.to[0]+' '+-e.to[1];
    if(e.kind==='line')return ' L '+to;
    const large=dot(minus(e.mid,e.center),minus(e.from,e.center))<0?1:0;
    const sweep=cross(minus(e.mid,e.from),minus(e.to,e.mid))>0?0:1;
    return ' A '+[e.radius,e.radius,0,large,sweep,to].join(' ');
  }).join('')+' Z';
}
