import type { CadSketchEntityId } from '../../contracts/ids';
import { createCadId } from '../../contracts/ids';
import { shapeGeometry } from '../SketchShapeGeometry';
import {requireTangentSupports} from '../SketchShapeTangents';
import { isProjection, isSampled } from '../../contracts/sketchShapes';
import {isCurve,validateCurve} from '../../contracts/sketchCurves';
import { defineSketchCommandHandler, requireSketch, requireSketchAvailability } from './SketchCommandHandlerShared';
import { addCoincidentConstraint } from './SketchCoincidentConstraintOwner';
import { addLinePairConstraint } from './SketchLinePairConstraintOwner';
import { addLineCircleTangentConstraint } from './SketchTangentConstraintOwner';
import { constrainRectangle } from './SketchConstraintCommandHandlers';

/** The complete contour is a single undo frame. Only ordinary editable sketch
 * entities and solver-supported relations survive saving the document. */
export const sketchShapeCommand = defineSketchCommandHandler<'sketch.shape'>({
  availability: requireSketchAvailability,
  execute(part,{payload}) {
    const {sketchId,mode} = payload;
    const sketch = requireSketch(part,sketchId);
    if(payload.detachProjection){
      const links=sketch.projections??[];
      const rest=links.filter(p=>p.mode!==mode||p.id!==payload.detachProjection);
      if(rest.length===links.length)throw Error('Связь проекции не найдена');
      if(rest.length)sketch.projections=rest;
      else delete sketch.projections;
      return {ok:true,changed:true};
    }
    if(mode==='sketch.arcTangent'||mode==='sketch.circleTan2'||mode==='sketch.circleTan3')
      requireTangentSupports(sketch,payload.lines??[]);
    const geometry = shapeGeometry(payload,sketch.entities);
    const additions = geometry.map(edge=>({...edge,id:createCadId<CadSketchEntityId>('entity')}));
    const ids = additions.map(e=>e.id);
    // Keep even direct handler calls atomic if a relation is rejected.
    const next = {...sketch,entities:[...sketch.entities,...additions],constraintIds:[...sketch.constraintIds]};
    const target = {...part,sketches:part.sketches.map(s=>s===sketch?next:s),constraints:[...part.constraints]};
    if (mode==='sketch.point') for (const id of ids.slice(1))
      addCoincidentConstraint(target,sketchId,[{entityId:ids[0],point:'a'},{entityId:id,point:'a'}]);
    if (mode==='sketch.rectangleCenter') constrainRectangle(target,sketchId,ids);
    if (mode==='sketch.circleTan2' || mode==='sketch.circleTan3')
      for (const id of payload.lines!) addLineCircleTangentConstraint(target,sketchId,id,ids[0]);
    const polygon=mode.startsWith('sketch.polygon');
    if (polygon || mode==='sketch.rectangle3' || mode==='sketch.polyline' || isSampled(mode)) {
      const closed = polygon || mode==='sketch.rectangle3' || mode==='sketch.ellipse'
        || (ids.length>1 && payload.points[0].every((v,i)=>v===payload.points.at(-1)![i]));
      for (let i=0; i<ids.length; i++) {
        const a = ids[i], b = ids[(i+1)%ids.length];
        if (closed || i<ids.length-1)
          addCoincidentConstraint(target,sketchId,[{entityId:a,point:'b'},{entityId:b,point:'a'}]);
        if (i===ids.length-1 || !polygon && mode!=='sketch.rectangle3') continue;
        addLinePairConstraint(target,sketchId,mode==='sketch.rectangle3'?'perpendicular':'equal',a,b);
      }
    }
    if(payload.projection){
      if(!isProjection(mode))throw Error('Неверный вид проекции');
      sketch.projections=[...sketch.projections??[],{...structuredClone(payload.projection),
        mode,id:createCadId('projection'),outputs:ids,construction:!!payload.construction}];
    }
    if(isCurve(mode)){
      const curve={exact:true as const,mode,outputs:ids.slice(),segments:payload.segments??48,
        points:structuredClone(payload.points),...mode==='sketch.conic'&&{size:payload.size??.5}};
      validateCurve(curve);
      sketch.curves=[...sketch.curves??[],curve];
    }
    sketch.entities = next.entities;
    sketch.constraintIds = next.constraintIds;
    part.constraints = target.constraints;
    return {ok:true,changed:true,createdIds:ids};
  },
});
