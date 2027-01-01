import type { CadSketchEntityId } from '../../contracts/ids';
import { createCadId } from '../../contracts/ids';
import { changeGeometry } from '../SketchChangeGeometry';
import { defineSketchCommandHandler, requireSketch, requireSketchAvailability } from './SketchCommandHandlerShared';
import { reconcileTrimExtendDependencies } from './SketchTrimExtendReconcile';
import { addCoincidentConstraint } from './SketchCoincidentConstraintOwner';
import { addsRelation } from '../../contracts/sketchChanges';
import { sketchRelations } from './SketchRelations';
import { changeRelations } from './SketchChangeRelations';
import { isPatternMode } from '../../contracts/sketchPatterns';
import { applySketchPattern } from './SketchPatternCommand';
import { stretchRoundProfile } from './StretchRoundProfile';
import { checkProfileEdit } from './ProfileNesting';
import {editCurve} from './CurveControlEdit';
import {transformCurves} from './CurveOutputs';

export const sketchChangeCommand = defineSketchCommandHandler<'sketch.change'>({
  availability:requireSketchAvailability,
  execute(part,{payload}){
    const {sketchId,mode}=payload;
    if(payload.curve!==undefined)return editCurve(part,requireSketch(part,sketchId),payload);
    if(isPatternMode(mode))return applySketchPattern(part,requireSketch(part,sketchId),payload);
    if(payload.patternId!==undefined||payload.patternAction!==undefined)throw Error('Выберите команду массива');
    if(addsRelation(mode)) return sketchRelations(part,payload);
    const source=requireSketch(part,sketchId);
    if(mode==='sketch.stretch'&&payload.values.radius!==undefined)return stretchRoundProfile(part,source,payload);
    const plan=changeGeometry(payload,source.entities);
    const ids=new Set(plan.updated.map(e=>e.id));
    const affected=part.constraints.filter(c=>c.entityIds.some(id=>ids.has(id)));
    if (affected.some(c=>c.type==='fixed')) throw new Error('В выборке есть зафиксированный отрезок');
    if (!plan.endpoints && affected.some(c=>!c.entityIds.every(id=>ids.has(id))))
      throw new Error('Выберите весь связанный контур или создайте копию');
    if (plan.endpoints && affected.some(c=>['equal','symmetric','pointOnCurve','concentric','tangent'].includes(c.type)))
      throw new Error('Зависимость не позволяет изменять границы. Снимите ограничение');
    const next={...part,constraints:structuredClone(part.constraints),dimensions:structuredClone(part.dimensions)};
    const sketch={...source,constraintIds:[...source.constraintIds],dimensionIds:[...source.dimensionIds],
      entities:source.entities.map(e=>plan.updated.find(item=>item.id===e.id)??e)};
    next.sketches=part.sketches.map(s=>s===source?sketch:s);
    const additions=plan.added.map(edge=>({...edge,id:createCadId<CadSketchEntityId>('entity')}));
    sketch.entities.push(...additions);
    const warnings:string[]=[];
    changeRelations(next,sketch,payload,ids,additions.map(e=>e.id),warnings);
    const dimensions=next.dimensions.filter(d=>d.entityIds.some(id=>ids.has(id)));
    if (mode==='sketch.scale') for(const d of dimensions) {
      if (!d.entityIds.every(id=>ids.has(id))) throw new Error('Размер относится к другим элементам');
      if(d.type!=='angular')d.value*=payload.values.scale;
    }
    const ends=plan.endpoints;
    if(ends) {
      for (const [i,primary] of plan.updated.entries()) {
        const original=source.entities.find(e=>e.id===primary.id)!;
        if(mode==='sketch.split'&&original.type==='line'){
          const tail=additions.at(-1)!;
          for (const c of next.constraints)if(c.type==='coincident') {
            for(const ref of c.data.refs) if(ref.entityId===primary.id && ref.point==='b'){
              ref.entityId=tail.id;
              c.entityIds[c.entityIds.indexOf(primary.id)]=tail.id;
            }
          }
        }
        const result=reconcileTrimExtendDependencies({part:next,sketch,targetId:primary.id,oldType:original.type,
          newType:primary.type,primary,endpointUse:ends[i]});
        warnings.push(...result.warnings);
        if(mode.startsWith('sketch.chamfer')){
          addCoincidentConstraint(next,sketchId,[
            {entityId:primary.id,point:ends[i].a==='drop'?'a':'b'},
            {entityId:additions[0].id,point:i===0?'a':'b'},
          ]);
        }
      }
      if(next.dimensions.length!==part.dimensions.length) throw new Error('Сначала снимите несовместимые размеры');
    }
    if(mode==='sketch.stretch'&&payload.vertices&&part.features.some(f=>f.parameters.sketchId===sketchId))
      checkProfileEdit(source,sketch);
    transformCurves(source,sketch,payload,additions.map(e=>e.id));
    if(plan.fitPoints)sketch.curves=[...source.curves??[],{exact:true,mode:'sketch.spline',points:plan.fitPoints,
      outputs:[...ids,...additions.map(e=>e.id)],segments:payload.values.segments??48}];
    Object.assign(source,sketch);
    part.dimensions=next.dimensions;
    part.constraints=next.constraints;
    return {ok:true,changed:true,createdIds:additions.map(e=>e.id),warnings};
  },
});
