import type {CadSketch,CadSketchEntity as Entity,CadPoint2 as P,CadPartDocument} from '../../contracts/document';
import {formulaRows} from '../../contracts/dimensionExpressions';
import {derivedCurves,checkRound,fixedChord} from './RoundConstraints';
import {tangentChain,endpoints,fitChord} from './TangentChain';
import type {ChangeInput} from '../../contracts/sketchChanges';
import {dist,eps} from '../SketchShapeMath';
import {buildCurveFillet} from '../SketchArcFillet';
import {analyzePrismProfiles} from '../SketchProfile';
import {checkProfileEdit} from './ProfileNesting';

export type RoundCurve=Exclude<Entity,{type:'line'}>;

export const radiusOf=(e:RoundCurve)=>e.type==='arc'?e.data.radius:e.data.diameter/2;
const close=(p:P,q:P)=>dist(p,q)<eps;
const vertices=(e:Entity)=>e.type==='circle'?[]:endpoints(e);

export function profileSources(s:CadSketch){
  const copies=derivedCurves(s);
  return s.entities.filter((e):e is RoundCurve=>e.type!=='line'&&!e.data.construction&&!copies.has(e.id));
}

// Recognise the actual tangent connector with the same test as the fillet
// command. Never classify two arbitrary neighbours by their order in the file.
export function filletParents(s:CadSketch,e:RoundCurve){
  if(e.type!=='arc'||e.data.endAngle-e.data.startAngle>=Math.PI)return;
  const [a,b]=endpoints(e).map(p=>s.entities.filter(q=>q!==e&&!q.data.construction&&vertices(q).some(v=>close(v,p))));
  if(a.length!==1||b.length!==1||a[0]===b[0])return;
  // Both ends of the same two donors can be rounded. Only the picked
  // bridge participates in this local refit.
  const plan=buildCurveFillet([a[0],b[0],e],a[0],b[0],e.data.radius);
  if(plan.ok&&plan.geometry.replace===e.id)return [a[0],b[0]] as const;
}

export function roundRelations(part:Readonly<CadPartDocument>,s:CadSketch,e:RoundCurve){
  const links=part.constraints.filter(c=>c.entityIds.some(id=>id===e.id));
  const chord=fixedChord(part,s,e);
  const followsCenter=!!chord||!!filletParents(s,e);
  const fixed=derivedCurves(s).has(e.id)||links.some(c=>c.type==='fixed');
  const d=part.dimensions.find(d=>d.driving&&d.entityIds[0]===e.id&&(d.type==='diameter'||d.type==='radius'));
  const formula=d&&formulaRows(part).find(row=>row.id===d.id)?.expression;
  const canSize=!fixed&&!formula&&!links.some(c=>c.type==='equal');
  const canMove=!fixed&&!followsCenter&&!links.some(c=>c.type==='concentric');
  const reason=fixed?'Положение кривой задаёт привязка.':formula?'Размер задан формулой «'+formula+'».':
    chord?'Центр дуги определяет закреплённая хорда. Измените радиус.':
    followsCenter?'Центр скругления определяют касания. Измените радиус.':undefined;
  return {canMove,canSize,reason,followsCenter};
}

function reshape(part:Readonly<CadPartDocument>|undefined,s:CadSketch,e:RoundCurve,center:P,radius:number,connector=filletParents(s,e)){
  if(e.type==='circle')return s.entities.map(q=>q===e?{...e,data:{...e.data,center,diameter:radius*2}}:q);
  const chord=part&&fixedChord(part,s,e);
  if(chord){
    if(!close(e.data.center,center))throw Error('Центр дуги определяет закреплённая хорда.');
    const arc=fitChord(e,chord,radius);
    return s.entities.map(q=>q===e?arc:q);
  }
  if(connector){
    if(!close(e.data.center,center))throw Error('Центр скругления определён касаниями.');
    const plan=buildCurveFillet([...connector,e],connector[0],connector[1],radius);
    if(!plan.ok||plan.geometry.replace!==e.id)throw Error('Скругление не помещается между соседними кривыми.');
    return s.entities.map((q):Entity=>{
      if(q===e)return {...e,data:{...e.data,...plan.geometry.arc}};
      const entry=plan.geometry.lines.find(l=>l.entityId===q.id);
      if(!entry)return q;
      return 'center' in entry.data?{id:q.id,type:'arc',data:entry.data}:{id:q.id,type:'line',data:entry.data};
    });
  }
  const arc={...e,data:{...e.data,center,radius}};
  const linked=tangentChain(s,e,arc);
  if(linked)return linked;
  const before=endpoints(e),after=endpoints(arc);
  const move=(p:P)=>{
    const i=before.findIndex(v=>close(p,v));
    return i<0?p:after[i];
  };
  return s.entities.map(q=>{
    if(q===e)return arc;
    if(q.data.construction||q.type==='circle')return q;
    if(q.type==='arc')return q;
    const {from,to}=q.data,a=move(from),b=move(to);
    if(a===from&&b===to)return q;
    if(dist(a,b)<=eps)throw Error('Изменение убирает соседний отрезок.');
    return {...q,data:{...q.data,from:a,to:b}};
  });
}

export function previewRound(s:CadSketch,e:RoundCurve,center:P,radius:number,connector=filletParents(s,e),
  part?:Readonly<CadPartDocument>){
  const entities=reshape(part,s,e,center,radius,connector);
  if(part&&e.type==='arc')checkRound(part,s,e,entities);
  return entities;
}

// Operation parameters, the dimension inspector and formulas all write
// through rebindProfileDimension. Resize the same connected sketch here
// before publishing the driving scalar. Keep the driver's object live for
// the caller and publish the sketch copy only after validating all donors.
export function syncArcDimension(part:CadPartDocument,dimension:CadPartDocument['dimensions'][number],
  value:number,insertingInto?:CadSketch){
  if(dimension.type!=='radius'||!insertingInto&&value===dimension.value)return false;
  const s=insertingInto??part.sketches.find(q=>q.dimensionIds.includes(dimension.id));
  if(!s)return false;
  const e=s.entities.find(q=>q.id===dimension.entityIds[0]);
  if(!e||e.type!=='arc'||e.data.construction)return false;
  if(insertingInto&&part.dimensions.some(d=>d.driving&&d.type==='radius'&&d.entityIds[0]===e.id))
    throw Error('Измените существующий радиус дуги.');
  // A new driver is not registered yet. Its baseline is the arc itself.
  if(insertingInto&&value===e.data.radius)return false;
  // A closed sketch already owns its implicit endpoint connections before
  // extrusion. Open sketches may rely on PlaneGCS to solve free geometry.
  if(!part.features.some(f=>f.parameters.sketchId===s.id)&&!analyzePrismProfiles(s).ok)return false;
  const entities=reshape(part,s,e,e.data.center,value);
  const dimensions=checkRound(part,s,e,entities,true);
  const updated={...s,entities};
  checkProfileEdit(s,updated);
  part.sketches=part.sketches.map(q=>q===s?updated:q);
  for(const [i,d] of dimensions.entries())if(!d.driving&&part.dimensions[i]!==d)part.dimensions[i]=d;
  return true;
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
    throw Error('Измените окружность через параметры операции.');
  const center:P=[x,y];
  if(close(center,e.data.center)&&Math.abs(radiusOf(e)-radius)<eps)return {ok:true,changed:false};
  const entities=reshape(part,s,e,center,radius);
  const dimensions=checkRound(part,s,e,entities);
  checkProfileEdit(s,{...s,entities});
  s.entities=entities;
  part.dimensions=dimensions;
  return {ok:true,changed:true};
}
