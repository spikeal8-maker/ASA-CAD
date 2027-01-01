import type {CadPartDocument,CadSketch} from '../../contracts/document';
import type {ChangeInput} from '../../contracts/sketchChanges';
import type {SketchCurve} from '../../contracts/sketchCurves';
import {curvesOf} from '../LegacyCurveControls';
import {curvePreview} from '../CurveControlGeometry';
import {matchesCurve} from '../SampledControlGeometry';
import {checkProfileEdit} from './ProfileNesting';

function eraseCurve(part:CadPartDocument,s:CadSketch,c:SketchCurve){
  const ids=new Set(c.outputs);
  if(part.features.some(f=>f.parameters.sketchId===s.id)||s.patterns?.some(p=>p.sources.some(id=>ids.has(id)))||
     part.dimensions.some(d=>d.entityIds.some(id=>ids.has(id)))||part.constructions?.some(o=>o.link?.sketchId===s.id))
    throw Error('Кривая участвует в построении. Сначала измените зависимые операции или размеры.');
  const removed=new Set(part.constraints.filter(k=>{
    if(!k.entityIds.some(id=>ids.has(id)))return false;
    if(k.type!=='coincident'||k.entityIds.some(id=>!ids.has(id)))throw Error('Сначала снимите внешние связи кривой.');
    return true;
  }).map(k=>k.id));
  s.entities=s.entities.filter(e=>!ids.has(e.id));
  s.curves=s.curves?.filter(a=>a!==c);
  if(!s.curves?.length)delete s.curves;
  s.constraintIds=s.constraintIds.filter(id=>!removed.has(id));
  part.constraints=part.constraints.filter(k=>!removed.has(k.id));
  return {ok:true,changed:true};
}

export function editCurve(part:CadPartDocument,s:CadSketch,input:ChangeInput){
  const edit=input.curve;
  if(!edit||typeof edit!=='object'||input.mode!=='sketch.stretch'||input.copy||input.vertices||
    input.patternId!==undefined||input.patternAction!==undefined||input.picks.length||Object.keys(input.values).length)
    throw Error('Выберите кривую для редактирования.');
  const curves=curvesOf(s,part);
  const c=curves.find(item=>item.outputs[0]===input.entityIds[0]);
  if(!c||input.entityIds.length!==c.outputs.length||input.entityIds.some((id,i)=>id!==c.outputs[i])||!matchesCurve(s,c))
    throw Error('Кривая изменилась. Выберите весь профиль заново.');
  if('remove' in edit){
    if(edit.remove!==true)throw Error('Недопустимая команда.');
    return eraseCurve(part,s,c);
  }
  if(!Array.isArray(edit.points)||c.mode!=='sketch.conic'&&edit.size!==undefined)
    throw Error('Проверьте параметры кривой.');
  const result=curvePreview({...s,curves},c,structuredClone(edit.points),edit.size??c.size);
  const changed=new Set(result.entities.filter((e,i)=>e!==s.entities[i]).map(e=>e.id));
  // A pole can have compact support entirely between solver nodes. The
  // analytic profile can change even when every solver chord is identical.
  if(!changed.size){
    for(const [prev,next] of [[c,result.curve] as const,...result.adjacent]){
      if(JSON.stringify(prev)!==JSON.stringify(next))for(const id of prev.outputs)changed.add(id);
    }
    if(!changed.size)return {ok:true,changed:false};
  }
  for(const k of part.constraints){
    if(k.entityIds.some(id=>changed.has(id))&&k.type==='fixed')throw Error('Участок кривой зафиксирован.');
  }
  if(part.dimensions.some(d=>d.driving&&d.entityIds.some(id=>changed.has(id))))
    throw Error('Положение задаётся размером. Измените управляющий размер в эскизе.');
  const updated=curves.filter(item=>item===c||result.adjacent.has(item)||s.curves?.includes(item))
    .map(item=>item===c?result.curve:result.adjacent.get(item)??item);
  checkProfileEdit(s,{...s,entities:result.entities,curves:updated});
  s.entities=result.entities;
  s.curves=updated;
  return {ok:true,changed:true};
}
