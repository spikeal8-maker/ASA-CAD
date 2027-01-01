import type {CadSketch,CadSketchEntity as Entity,CadPoint2 as P} from '../contracts/sketch';
import type {SketchCurve} from '../contracts/sketchCurves';
import {closePoint,curveLines,matchesCurve} from './SampledControlGeometry';
import {cross,dist,dot,eps,left,minus,plus,polar,unit} from './SketchShapeMath';

const ends=(e:Entity)=>e.type==='line'?[e.data.from,e.data.to]:e.type==='arc'?
  [e.data.startAngle,e.data.endAngle].map(t=>polar(e.data.center,e.data.radius,t)):[];
const parallel=(a:P,b:P)=>Math.abs(cross(a,b))<eps;
const locked=()=>{throw Error('Конец связан с другой кривой. Сохраните положение стыка.');};
const contacts=(s:CadSketch,p:P)=>s.entities.reduce((count,e)=>
  count+ends(e).filter(q=>closePoint(p,q)).length,0);

// A three-point curve shares its middle pole with its far end. A corner
// there can change angle, but an additional tangency cannot be broken.
function sharedPole(s:CadSketch,c:SketchCurve,i:number){
  if(c.points.length!==3)return false;
  const p=c.points[2-i],count=contacts(s,p);
  if(count===1)return false;
  if(count!==2||c.tangents?.[i?0:1])return true;
  const neighbor=s.entities.find(e=>!c.outputs.includes(e.id)&&ends(e).some(v=>closePoint(p,v)));
  if(neighbor?.type!=='line'||s.curves?.some(o=>o.outputs.includes(neighbor.id)))return true;
  const axis=unit(neighbor.data.from,neighbor.data.to);
  const lines=curveLines(c,s.id);
  return parallel(axis,unit(p,c.points[1]))||parallel(axis,unit(p,i?lines[0].to:lines.at(-1)!.from));
}

/** Transport both tangent arms with a regular G1 junction. */
function junction(s:CadSketch,c:SketchCurve,i:number,h:number,other:SketchCurve,at:number,
  target:P,proposed:P){
  const origin=c.points[i],p=other.points,j=at?p.length-1:0,k=at?p.length-2:1;
  if(c.mode==='sketch.conic'||other.mode==='sketch.conic'||contacts(s,origin)!==2||
     !closePoint(origin,p[j])||closePoint(origin,c.points[h])||closePoint(origin,p[k])||
     sharedPole(s,c,i)||sharedPole(s,other,j))
    return locked();
  const axis=unit(origin,c.points[h]),reverse=unit(origin,p[k]);
  if(!parallel(axis,reverse)||dot(axis,reverse)>=0)return locked();
  const length=closePoint(proposed,c.points[h])?dist(origin,c.points[h]):dot(minus(proposed,target),axis);
  if(length<=eps)throw Error('Управляющая точка не должна пересекать стык.');
  const moved=[...p];
  moved[j]=target;moved[k]=plus(p[k],minus(target,origin));
  const [a,b]=other.tangents??[null,null];
  const neighbor:SketchCurve={...other,points:moved,tangents:at?[a,reverse]:[reverse,b]};
  return {axis,handle:plus(target,axis,length),neighbor};
}

/** A closed spline owns both sides of its seam. Preserve an existing G1
 * contact, but do not round a deliberate corner. Moving one arm rotates
 * the opposite arm while retaining its independent length. */
function closeSeam(s:CadSketch,c:SketchCurve,points:P[]):[P,P]|undefined{
  const p=c.points,n=p.length-1,origin=p[0],last=n-1;
  if(c.mode==='sketch.conic'||!closePoint(origin,p[n]))return;
  if(closePoint(origin,points[0]))points[0]=points[n];
  else if(!closePoint(origin,points[n])&&!closePoint(points[0],points[n]))
    throw Error('Сохраните замыкание кривой.');
  const target=points[0];
  points[n]=target;
  if(!c.tangents&&points.every((v,i)=>closePoint(v,p[i])))return;
  if(closePoint(origin,p[1])||closePoint(origin,p[last]))return;
  const a=unit(origin,p[1]),b=unit(origin,p[last]);
  if(!parallel(a,b)||dot(a,b)>=0)return;
  const delta=minus(target,origin);
  const follows=(i:number)=>closePoint(points[i],p[i])||closePoint(points[i],plus(p[i],delta));
  const firstFree=follows(1),lastFree=follows(last);
  if(contacts(s,origin)!==2&&(!closePoint(origin,target)||!firstFree||!lastFree))locked();
  if(firstFree&&lastFree){
    points[1]=plus(p[1],delta);points[last]=plus(p[last],delta);
  }else if(firstFree||lastFree){
    const fixed=firstFree?last:1,other=firstFree?1:last;
    points[other]=plus(target,unit(target,points[fixed]),-dist(origin,p[other]));
  }
  const start=unit(target,points[1]),end=unit(target,points[last]);
  if(!parallel(start,end)||dot(start,end)>=0)throw Error('Ручки замыкания должны лежать на общей касательной.');
  return [start,end];
}

/** Adjust adjacent free edges at the shared node. A tangent contact must
 * remain tangent in the analytic controls and the solver chords. */
export function curvePreview(s:CadSketch,c:SketchCurve,proposed:readonly P[],size?:number){
  const n=c.points.length-1,conic=c.mode==='sketch.conic';
  if(n!==proposed.length-1||!proposed.every(p=>Array.isArray(p)&&p.length===2&&
    p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)))throw Error('Проверьте координаты точек кривой.');
  const points=[...proposed];
  const ellipse=c.mode==='sketch.ellipse';
  const seam=ellipse?undefined:closeSeam(s,c,points);
  const own=new Set(c.outputs),protectedIds=new Set(s.curves?.flatMap(other=>other.outputs));
  for(const p of s.projections??[])for(const id of p.outputs)protectedIds.add(id);
  for(const p of s.patterns??[])for(const id of p.copies)protectedIds.add(id);
  const entities=s.entities.slice(),directions:[P|null,P|null]=seam??[null,null];
  const lines=curveLines(c,s.id);
  const projected=new Map<number,P>();
  const adjacent=new Map<SketchCurve,SketchCurve>();
  for(const side of [0,1] as const){
    if(ellipse)break;
    const i=side?(conic?1:n):0,h=conic?2:side?n-1:1;
    const origin=c.points[i],target=points[i],moved=!closePoint(origin,target);
    const chord=unit(origin,side?lines.at(-1)!.from:lines[0].to);
    const tangent=closePoint(origin,c.points[h])?chord:unit(origin,c.points[h]);
    for(const [index,e] of s.entities.entries()){
      if(own.has(e.id)||e.data.construction)continue;
      const vertices=ends(e);
      const at=vertices.findIndex(p=>closePoint(origin,p));
      if(at<0)continue;
      // The sampled neighbour's first chord is only an approximation of
      // its end derivative. Preserve analytic G1 and align both solver chords.
      const other=s.curves?.find(o=>o.outputs.at(at?-1:0)===e.id);
      if(other&&!matchesCurve(s,other))locked();
      if(moved&&other){
        const joint=junction(s,c,i,h,adjacent.get(other)??other,at,target,proposed[h]);
        directions[side]=joint.axis;
        points[h]=joint.handle;adjacent.set(other,joint.neighbor);
        continue;
      }
      if(moved&&(protectedIds.has(e.id)||e.type!=='line'))locked();
      const pole=other?.points[other.mode==='sketch.conic'?2:at?other.points.length-2:1];
      const direction=(a:P)=>pole&&!closePoint(a,pole)?unit(a,pole):
        e.type==='line'?unit(a,vertices[1-at]):left(unit(e.data.center,a));
      const prev=direction(origin);
      if(parallel(prev,tangent)||parallel(prev,chord)){
        if(other){
          const [a,b]=(adjacent.get(other)??other).tangents??[null,null];
          adjacent.set(other,{...adjacent.get(other)??other,tangents:at?[a,prev]:[prev,b]});
        }
        let axis=direction(target);
        if(dot(chord,axis)<0)axis=minus([0,0],axis);
        const first=directions[side];
        if(first&&!parallel(first,axis))locked();
        directions[side]=axis;
        if(parallel(prev,tangent)){
          const length=dot(minus(proposed[h],target),axis);
          if(length<=eps)throw Error('Управляющая точка не должна пересекать стык.');
          const q=plus(target,axis,length),prior=projected.get(h);
          if(prior&&!closePoint(prior,q))throw Error('Две касательные задают эту точку. Измените коэффициент формы.');
          points[h]=q;projected.set(h,q);
        }
      }
      const next=entities[index];
      if(moved&&next.type==='line'){
        const data={...next.data,[at?'to':'from']:target};
        if(dist(data.from,data.to)<=eps)throw Error('После изменения исчезнет смежный отрезок.');
        entities[index]={...next,data};
      }
    }
  }
  const curve:SketchCurve={...c,exact:true,points,...conic&&{size}};
  if(directions.some(Boolean))curve.tangents=directions;
  else delete curve.tangents;
  for(const item of adjacent.values())item.exact=true;
  const updates=[curve,...adjacent.values()];
  const byId=new Map(updates.flatMap(item=>curveLines(item,s.id).map((edge,i)=>[item.outputs[i],edge] as const)));
  for(const [i,e] of entities.entries()){
    const segment=byId.get(e.id);
    if(!segment||e.type!=='line')continue;
    if(!closePoint(e.data.from,segment.from)||!closePoint(e.data.to,segment.to))
      entities[i]={...e,data:{...e.data,...segment}};
  }
  return {curve,entities,adjacent};
}
