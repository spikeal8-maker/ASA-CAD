import type {CadSketch,CadSketchEntity as Entity,CadPoint2 as P,CadPartDocument} from '../../contracts/document';
import {patternCopyIds} from '../../contracts/sketchPatterns';
import type {ChangeInput} from '../../contracts/sketchChanges';
import {dist,eps,polar} from '../SketchShapeMath';
import {buildCurveFillet} from '../SketchArcFillet';
import {checkProfileEdit} from './ProfileNesting';

export type RoundCurve=Exclude<Entity,{type:'line'}>;
type Arc=Extract<Entity,{type:'arc'}>;

export const radiusOf=(e:RoundCurve)=>e.type==='arc'?e.data.radius:e.data.diameter/2;
const close=(p:P,q:P)=>dist(p,q)<eps;
const ends=({data:d}:Arc)=>[d.startAngle,d.endAngle].map(t=>polar(d.center,d.radius,t));
const vertices=(e:Entity)=>e.type==='arc'?ends(e):e.type==='line'?[e.data.from,e.data.to]:[];

export function profileSources(s:CadSketch){
  const copies=patternCopyIds(s);
  for(const p of s.projections??[])for(const id of p.outputs)copies.add(id);
  return s.entities.filter((e):e is RoundCurve=>e.type!=='line'&&!e.data.construction&&!copies.has(e.id));
}

// Recognise the actual tangent connector with the same test as the fillet
// command. Never classify two arbitrary neighbours by their order in the file.
export function filletParents(s:CadSketch,e:RoundCurve){
  if(e.type!=='arc'||e.data.endAngle-e.data.startAngle>=Math.PI)return;
  const [a,b]=ends(e).map(p=>s.entities.filter(q=>q!==e&&!q.data.construction&&vertices(q).some(v=>close(v,p))));
  if(a.length!==1||b.length!==1||a[0]===b[0])return;
  const plan=buildCurveFillet(s.entities,a[0],b[0],e.data.radius);
  if(plan.ok&&plan.geometry.replace===e.id)return [a[0],b[0]] as const;
}

export function previewRound(s:CadSketch,e:RoundCurve,center:P,radius:number,connector=filletParents(s,e)){
  if(e.type==='circle')return s.entities.map(q=>q===e?{...e,data:{...e.data,center,diameter:radius*2}}:q);
  if(connector){
    if(!close(e.data.center,center))throw Error('Центр скругления определён касаниями.');
    const plan=buildCurveFillet(s.entities,connector[0],connector[1],radius);
    if(!plan.ok||plan.geometry.replace!==e.id)throw Error('Скругление не помещается между соседними кривыми.');
    return s.entities.map((q):Entity=>{
      if(q===e)return {...e,data:{...e.data,...plan.geometry.arc}};
      const entry=plan.geometry.lines.find(l=>l.entityId===q.id);
      if(!entry)return q;
      return 'center' in entry.data?{id:q.id,type:'arc',data:entry.data}:{id:q.id,type:'line',data:entry.data};
    });
  }
  const arc={...e,data:{...e.data,center,radius}};
  const before=ends(e),after=ends(arc);
  const move=(p:P)=>{
    const i=before.findIndex(v=>close(p,v));
    return i<0?p:after[i];
  };
  return s.entities.map(q=>{
    if(q===e)return arc;
    if(q.data.construction||q.type==='circle')return q;
    if(q.type==='arc'){
      if(ends(q).some(p=>!close(move(p),p)))throw Error('Смежные дуги требуют совместной правки в эскизе.');
      return q;
    }
    const {from,to}=q.data,a=move(from),b=move(to);
    if(a===from&&b===to)return q;
    if(dist(a,b)<=eps)throw Error('Изменение убирает соседний отрезок.');
    return {...q,data:{...q.data,from:a,to:b}};
  });
}

/** Stretch one solved arc or free circle in place, keeping all feature IDs.
 * A consumed circle uses feature.editParameter and its reference rebind. */
export function stretchRoundProfile(part:CadPartDocument,s:CadSketch,input:ChangeInput){
  const e=profileSources(s).find(q=>q.id===input.entityIds[0]);
  const {x,y,radius}=input.values;
  if(!e||input.entityIds.length!==1||input.copy||input.vertices||input.picks.length||
    ![x,y,radius].every(n=>Number.isFinite(n)&&Math.abs(n)<=100000)||radius<=eps)
    throw Error('Проверьте выбранную кривую, её центр и радиус.');
  if(e.type==='circle'&&part.features.some(f=>f.parameters.sketchId===s.id&&
    ['extrude','cut-extrude','revolve','cut-revolve'].includes(f.type)))
    throw Error('Измените окружность через параметры выдавливания.');
  const center:P=[x,y];
  if(close(center,e.data.center)&&Math.abs(radiusOf(e)-radius)<eps)return {ok:true,changed:false};
  const entities=previewRound(s,e,center,radius);
  const changed=new Set(entities.filter((q,i)=>q!==s.entities[i]).map(q=>q.id));
  const affected=(ids:string[])=>ids.some(id=>changed.has(id as Entity['id']));
  const blocked=()=>{throw Error('Размер или связь задают положение кривой. Измените управляющий параметр эскиза.');};
  for(const c of part.constraints){
    if(!affected(c.entityIds))continue;
    if(c.type==='coincident'){
      const [a,b]=c.data.refs.map(ref=>{
        const q=entities.find(e=>e.id===ref.entityId);
        if(q&&(ref.point==='a'||ref.point==='b'))return vertices(q)[ref.point==='a'?0:1];
      });
      if(a&&b&&close(a,b))continue;
    }
    if(c.type!=='horizontal'&&c.type!=='vertical')blocked();
    const line=entities.find(q=>q.id===c.entityIds[0]),axis=c.type==='horizontal'?1:0;
    if(line?.type!=='line'||Math.abs(line.data.from[axis]-line.data.to[axis])>eps)blocked();
  }
  const dimensions=part.dimensions.map(d=>{
    if(!affected(d.entityIds))return d;
    if(d.entityIds[0]!==e.id||d.type!=='diameter'&&d.type!=='radius')blocked();
    return {...d,value:d.type==='diameter'?radius*2:radius};
  });
  const copies=patternCopyIds(s);
  if([...changed].some(id=>copies.has(id))||s.projections?.some(p=>affected(p.outputs)))blocked();
  checkProfileEdit(s,{...s,entities});
  s.entities=entities;
  part.dimensions=dimensions;
  return {ok:true,changed:true};
}
