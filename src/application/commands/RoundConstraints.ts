import type {CadSketch,CadSketchEntity as Entity,CadPoint2 as P,CadPartDocument,CadConstraint} from '../../contracts/document';
import {formulaRows} from '../../contracts/dimensionExpressions';
import {patternCopyIds} from '../../contracts/sketchPatterns';
import {cross,dist,dot,eps,minus,unit} from '../SketchShapeMath';
import {endpoints} from './TangentChain';

type Round=Exclude<Entity,{type:'line'}>;
const radius=(e:Round)=>e.type==='arc'?e.data.radius:e.data.diameter/2;
const close=(p:P,q:P)=>dist(p,q)<eps;

export function derivedCurves(s:CadSketch){
  const driven=patternCopyIds(s);
  for(const d of [...s.projections??[],...s.curves??[]])for(const id of d.outputs)driven.add(id);
  return driven;
}

// Return the fixed endpoints in the *arc's* order, independently of the
// direction the chord was drawn. A saved sketch can have unsolved seed
// coordinates: explicit endpoint links take precedence over proximity.
export function fixedChord(part:Readonly<CadPartDocument>,s:CadSketch,arc:Round):[P,P]|undefined{
  if(arc.type!=='arc')return;
  const fixed=new Set(part.constraints.filter(c=>c.type==='fixed').map(c=>c.entityIds[0]));
  if(!fixed.size)return;
  const pins=new Map<'a'|'b',{entityId:Entity['id'];point:'a'|'b'}>();
  for(const c of part.constraints){
    if(c.type!=='coincident')continue;
    const [a,b]=c.data.refs;
    const [source,target]=a.entityId===arc.id?[a,b]:[b,a];
    if(source.entityId===arc.id&&fixed.has(target.entityId)&&(source.point==='a'||source.point==='b')&&
       (target.point==='a'||target.point==='b'))pins.set(source.point,{entityId:target.entityId,point:target.point});
  }
  const [start,end]=endpoints(arc);
  for(const line of s.entities){
    if(line.type!=='line'||line.data.construction||!fixed.has(line.id))continue;
    const {from,to}=line.data;
    const matches=(key:'a'|'b',endpoint:'a'|'b')=>{
      const pin=pins.get(key);
      return pin?pin.entityId===line.id&&pin.point===endpoint:close(key==='a'?start:end,endpoint==='a'?from:to);
    };
    if(matches('a','a')&&matches('b','b'))return [from,to];
    if(matches('a','b')&&matches('b','a'))return [to,from];
  }
}

function tangent(a:Entity,b:Entity){
  if(a.type==='line'||b.type==='line'){
    const line=a.type==='line'?a:b,curve=a.type==='line'?b:a;
    if(curve.type==='line'||line.type!=='line')return false;
    const {from,to}=line.data;
    const gap=Math.abs(cross(unit(from,to),minus(curve.data.center,from)));
    return Math.abs(gap-radius(curve))<eps;
  }
  const gap=dist(a.data.center,b.data.center);
  return gap>eps&&Math.min(Math.abs(gap-radius(a)-radius(b)),Math.abs(gap-Math.abs(radius(a)-radius(b))))<eps;
}

function satisfied(c:CadConstraint,byId:Map<Entity['id'],Entity>){
  const [a,b]=c.entityIds.map(id=>byId.get(id)!);
  if(c.type==='coincident'){
    const [x,y]=c.data.refs.map(ref=>{
      const q=byId.get(ref.entityId)!;
      if(ref.point==='c'&&q.type!=='line')return q.data.center;
      if(q.type!=='circle'&&(ref.point==='a'||ref.point==='b'))return endpoints(q)[ref.point==='a'?0:1];
    });
    return x&&y&&close(x,y);
  }
  if(c.type==='tangent')return tangent(a,b);
  if(c.type==='concentric')return a.type!=='line'&&b.type!=='line'&&close(a.data.center,b.data.center);
  if(c.type==='equal'){
    const size=(q:Entity)=>q.type==='line'?dist(q.data.from,q.data.to):radius(q);
    return Math.abs(size(a)-size(b))<eps;
  }
  if(a.type!=='line'||c.type==='fixed')return false;
  const {from,to}=a.data;
  if(c.type==='horizontal')return Math.abs(from[1]-to[1])<eps;
  if(c.type==='vertical')return Math.abs(from[0]-to[0])<eps;
  if(b?.type!=='line')return false;
  if(c.type==='parallel'||c.type==='perpendicular'){
    const op=c.type==='parallel'?cross:dot;
    return Math.abs(op(unit(from,to),unit(b.data.from,b.data.to)))<eps;
  }
  return false;
}

// Only the selected driver may change. The geometry of every other driving
// size must already agree before committing to the normal PlaneGCS replay.
export function checkRound(part:Readonly<CadPartDocument>,s:CadSketch,source:Round,entities:Entity[],fromDriver=false){
  const changed=new Set(entities.filter((q,i)=>q!==s.entities[i]).map(q=>q.id));
  const affected=(ids:readonly Entity['id'][])=>ids.some(id=>changed.has(id));
  const driven=derivedCurves(s);
  if([...changed].some(id=>driven.has(id)))throw Error('Соседняя кривая зависит от массива, сплайна или проекции.');
  const byId=new Map(entities.map(q=>[q.id,q]));
  for(const c of part.constraints){
    if(!affected(c.entityIds))continue;
    if(!satisfied(c,byId))throw Error(c.type==='fixed'?'Соседний элемент зафиксирован.':
      'Положение соседнего элемента задаёт связь эскиза.');
  }
  const formulas=new Set(formulaRows(part).filter(row=>row.expression).map(row=>row.id));
  return part.dimensions.map(d=>{
    if(!affected(d.entityIds))return d;
    const q=byId.get(d.entityIds[0])!;
    let value:number|undefined;
    if(q.type!=='line'&&(d.type==='diameter'||d.type==='radius'))value=radius(q)*(d.type==='radius'?1:2);
    if(q.type==='line'&&d.entityIds.length===1){
      const {from,to}=q.data;
      if(d.type==='linear')value=dist(from,to);
      if(d.type==='horizontal'||d.type==='vertical'){
        const i=d.type==='horizontal'?0:1;
        value=Math.abs(to[i]-from[i]);
      }
    }
    if(value!==undefined&&Math.abs(value-d.value)<eps)return d;
    if(value===undefined||d.driving&&(q.id!==source.id||!fromDriver&&formulas.has(d.id)))
      throw Error('Размер соседнего элемента или формула не допускают такое изменение.');
    return {...d,value};
  });
}
