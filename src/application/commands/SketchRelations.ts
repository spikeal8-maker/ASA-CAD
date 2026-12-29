import type { CadPartDocument, CadSketch } from '../../contracts/document';
import { createCadId, type CadSketchEntityId as Id } from '../../contracts/ids';
import type { CadPoint2 as P, CadSketchLineEntity as Line } from '../../contracts/sketch';
import type { ChangeInput } from '../../contracts/sketchChanges';
import { requireSketch, requireSketchEntity } from './SketchCommandHandlerShared';
import { joinArcCurvature } from './SketchArcCurvature';
import { addCoincidentConstraint } from './SketchCoincidentConstraintOwner';
import { addLinePairConstraint } from './SketchLinePairConstraintOwner';
import { addPointOnCurveConstraint } from './SketchPointOnCurveConstraintOwner';
import { addLineOrientationConstraint, sketchConstraintCommandHandlers as constraints } from './SketchConstraintCommandHandlers';
import { addLinearDimension, sketchDimensionCommandHandlers as dimensions } from './SketchDimensionCommandHandlers';
import { cross, dist, eps, mid, minus, plus, unit } from '../SketchShapeMath';

type Ref={entityId:Id;point:'a'|'b'};
const a=(entityId:Id):Ref=>({entityId,point:'a'});
const b=(entityId:Id):Ref=>({entityId,point:'b'});

function relations(part:CadPartDocument,s:CadSketch){
  const pair=(x:Id,y:Id,type:'parallel'|'equal')=>{
    if(!part.constraints.some(c=>c.type===type&&c.entityIds.includes(x)&&c.entityIds.includes(y)))
      addLinePairConstraint(part,s.id,type,x,y);
  };
  const join=(x:Ref,y:Ref)=>{
    if(!part.constraints.some(c=>c.type==='coincident'&&[x,y].every(r=>c.data.refs.some(t=>
      t.entityId===r.entityId&&t.point===r.point))))addCoincidentConstraint(part,s.id,[x,y]);
  };
  const helper=(from:P,to:P,role:string)=>{
    if(!(dist(from,to)>eps))throw Error('Нулевая длина вспомогательной линии');
    const id=createCadId<Id>('entity');
    s.entities.push({id,type:'line',data:{from,to,construction:true,role}});
    return id;
  };
  const oriented=(id:Id)=>part.constraints.find(c=>
    (c.type==='horizontal'||c.type==='vertical')&&c.entityIds[0]===id)?.type;
  function autoDimension(ids:Id[]){
    const measured=new Set(part.dimensions.flatMap(d=>d.entityIds));
    // Collect coincident corners of each connected component to avoid the
    // redundant opposing dimensions of a closed orthogonal rectangle.
    const connected=new Map<Id,Id>();
    const root=(id:Id):Id=>connected.has(id)?root(connected.get(id)!):id;
    for(const c of part.constraints)if(c.type==='coincident'){
      const [x,y]=c.entityIds.map(root);
      if(x!==y)connected.set(x,y);
    }
    const keys=new Set<string>();
    const key=(e:Line)=>{
      const {from:p,to:q}=e.data;
      if(Math.min(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1]))>eps)return e.id;
      const i=Math.abs(p[0]-q[0])<eps?1:0;
      return [root(e.id),i,Math.min(p[i],q[i]),Math.max(p[i],q[i])].join(':');
    };
    for(const e of s.entities)if(e.type==='line'&&measured.has(e.id))keys.add(key(e));
    for(const entityId of ids){
      const e=requireSketchEntity(s,entityId);
      const uses=part.constraints.filter(c=>c.entityIds.includes(entityId));
      if(uses.some(c=>c.type==='fixed'))continue;
      if(e.type==='line'){
        if(e.data.construction)continue;
        const {from,to}=e.data;
        const [dx,dy]=minus(from,to);
        const dir=Math.abs(dx)<eps?'vertical':Math.abs(dy)<eps?'horizontal':null;
        if(dir&&!oriented(entityId)&&!uses.some(c=>c.type==='parallel'||c.type==='perpendicular'))
          addLineOrientationConstraint(part,s.id,dir,entityId);
        if(measured.has(entityId)||keys.has(key(e))||uses.some(c=>c.type==='equal'&&c.entityIds.some(id=>measured.has(id)))) continue;
        addLinearDimension(part,s.id,[entityId],dist(from,to));
        keys.add(key(e));
      }else if(!measured.has(entityId)){
        if(e.type==='circle')dimensions['dimension.diameter'].execute(part,{
          id:'dimension.diameter',payload:{sketchId:s.id,entityId,value:e.data.diameter},
        });
        else dimensions['dimension.radius'].execute(part,{
          id:'dimension.radius',payload:{sketchId:s.id,entityId,value:e.data.radius},
        });
      }
      measured.add(entityId);
    }
  }
  function datum(p:P,l:Line){
    const target=l.data.from;
    if(s.entities.some(e=>e.type==='line'&&e.data.role==='auto-datum'))
      throw Error('База уже задана');
    const to=plus(p,[1,0]);
    const entityId=helper(p,to,'auto-datum');
    constraints['constraint.fixed'].execute(part,{id:'constraint.fixed',
      payload:{sketchId:s.id,entityId,frozenGeometry:{type:'line',from:p,to}}});
    let source=a(entityId),start=p;
    for (const [stop,dir] of [[[target[0],p[1]],'horizontal'],[target,'vertical']] as const){
      const size=dist(start,stop);
      if(size<=eps)continue;
      const dim=helper(start,stop,'auto-offset');
      addLineOrientationConstraint(part,s.id,dir,dim);
      addLinearDimension(part,s.id,[dim],size);
      join(source,a(dim));
      source=b(dim);
      start=stop;
    }
    join(source,a(l.id));
  }
  function midpoint(x:Line,y:Line,p:P){
    const {from,to}=y.data,center=mid(from,to);
    const start=dist(p,x.data.from)<dist(p,x.data.to)?a(x.id):b(x.id);
    addPointOnCurveConstraint(part,s.id,start,y.id);
    const m=helper(from,center,'midpoint'),n=helper(center,to,'midpoint');
    join(a(m),a(y.id)); join(b(n),b(y.id));
    join(b(m),start); join(a(n),start); pair(m,n,'equal');
  }
  function collinear(x:Line,y:Line){
    if(!oriented(x.id)||oriented(x.id)!==oriented(y.id))pair(x.id,y.id,'parallel');
    const shared=part.constraints.some(c=>(c.type==='coincident'||c.type==='pointOnCurve')
      &&c.entityIds.includes(x.id)&&c.entityIds.includes(y.id));
    if(!shared)addPointOnCurveConstraint(part,s.id,a(x.id),y.id);
  }
  function polygon(lines:Line[]){
    const n=lines.length;
    if(n<3||n>64)throw Error('Укажите замкнутый выпуклый многоугольник из 3–64 отрезков');
    const first=lines[0],rest=lines.slice(1);
    const vertices=[{p:first.data.from,r:a(first.id)}];
    let last=first.data.to,ref=b(first.id),prev=first.id;
    while(rest.length){
      const i=rest.findIndex(l=>Math.min(dist(last,l.data.from),dist(last,l.data.to))<eps);
      if(i<0)throw Error('Укажите все стороны одного контура');
      const [l]=rest.splice(i,1);
      const direct=dist(last,l.data.from)<eps;
      const start=direct?a(l.id):b(l.id);
      vertices.push({p:last,r:start});
      join(ref,start); pair(prev,l.id,'equal');
      last=direct?l.data.to:l.data.from;
      ref=direct?b(l.id):a(l.id);
      prev=l.id;
    }
    if(dist(last,first.data.from)>eps)throw Error('Контур должен быть замкнут');
    join(ref,a(first.id));
    const turns=vertices.map(({p},i)=>{
      const q=vertices[(i+1)%n].p;
      return cross(unit(p,q),unit(q,vertices[(i+2)%n].p));
    });
    if(turns.some(t=>t*turns[0]<=0))throw Error('Укажите выпуклый контур');
    // Equal sides and n−3 equal chords constrain all internal angles.
    if(n>3){
      let prior:Id|undefined;
      for(let i=0;i<n-2;i++){
        const x=vertices[i],y=vertices[i+2];
        const id=helper(x.p,y.p,'polygon-chord');
        join(a(id),x.r); join(b(id),y.r);
        if(prior)pair(prior,id,'equal');
        prior=id;
      }
    }
  }
  return {autoDimension,datum,collinear,midpoint,polygon};
}

export function sketchRelations(part:CadPartDocument,input:ChangeInput){
  const {sketchId,entityIds,mode,picks,anchor}=input;
  const source=requireSketch(part,sketchId);
  if(!entityIds.length||new Set(entityIds).size!==entityIds.length||!anchor.every(Number.isFinite))
    throw Error('Проверьте выбор объектов');
  const sketch={...source,entities:[...source.entities],constraintIds:[...source.constraintIds],dimensionIds:[...source.dimensionIds]};
  const next={...part,sketches:part.sketches.map(s=>s===source?sketch:s),constraints:[...part.constraints],dimensions:[...part.dimensions]};
  const selected=entityIds.map(id=>requireSketchEntity(sketch,id));
  const lines=selected.filter((e):e is Line=>e.type==='line'&&!e.data.construction);
  const api=relations(next,sketch);
  if(mode==='constraint.smooth')joinArcCurvature(next,sketch,selected,picks);
  else if(mode.startsWith('sketch.auto')){
    if(mode==='sketch.autoDatum'){
      if(!lines.length)throw Error('Укажите отрезок для привязки к базе');
      api.datum(anchor,lines[0]);
    }
    api.autoDimension(entityIds);
  }else if(mode==='constraint.polygon'&&lines.length===selected.length)api.polygon(lines);
  else if(lines.length===2&&selected.length===2){
    if(mode==='constraint.midpoint'&&picks[0]?.every(Number.isFinite))api.midpoint(lines[0],lines[1],picks[0]);
    else if(mode==='constraint.collinear')api.collinear(lines[0],lines[1]);
    else throw Error('Укажите конец первого отрезка');
  }else throw Error('Выберите основные отрезки');
  const createdIds=[...sketch.entities.slice(source.entities.length).map(x=>x.id),
    ...sketch.constraintIds.slice(source.constraintIds.length),...sketch.dimensionIds.slice(source.dimensionIds.length)];
  if(createdIds.length){
    Object.assign(source,sketch); part.constraints=next.constraints; part.dimensions=next.dimensions;
  }
  return {ok:true,changed:createdIds.length>0,createdIds};
}
