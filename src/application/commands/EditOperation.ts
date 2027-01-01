import type {CadCommandMap,CadCommandResult} from '../../contracts/commands';
import {validateCadDocument,type CadPartDocument} from '../../contracts/document';
import {operationFields,type OperationField} from '../../contracts/operationFields';
import {holeEntries} from '../HoleProfiles';
import {tipLength} from '../../contracts/boreBottom';
import {readLimits} from '../../contracts/PrismLimits';
import {refreshSketchPatterns} from '../../contracts/sketchPatterns';
import {editDimension,editPatterns} from './OperationProfileEdit';
import {checkProfileEdit} from './ProfileNesting';
import {hasWorkplane} from './FollowWorkplane';
import {rebindExtrusion,rebindProfileDimension} from './ProfileReferences';
import {applySketchGrowthCommand} from './SketchCommandHandlers';
import {shiftCircleReferences} from './CircleReferences';


/** Dimension a free circle once. The same driver then appears in the two
 * sketch editors and a second edit reuses its stable id. */
function driveCircle(part:CadPartDocument,sketchId:unknown,field:OperationField,diameter:number){
  const index=part.sketches.findIndex(s=>s.id===sketchId);
  const sketch=structuredClone(part.sketches[index]);
  const circle=sketch?.entities.find(e=>e.id===field.circle);
  if(circle?.type!=='circle')throw Error('Не найдена окружность эскиза');
  part.sketches=part.sketches.slice();
  part.sketches[index]=sketch;
  if(field.coordinate!==undefined){
    const [x,y]=circle.data.center;
    if(sketch.entities.length===1)shiftCircleReferences(part,sketch,field.coordinate,diameter-circle.data.center[field.coordinate]);
    circle.data.center=field.coordinate===0?[diameter,y]:[x,diameter];
    return;
  }
  part.dimensions=part.dimensions.slice();
  const indexOfDriver=()=>part.dimensions.findIndex(d=>sketch.dimensionIds.includes(d.id)&&d.driving&&
    (d.type==='diameter'||d.type==='radius')&&d.entityIds[0]===circle.id);
  if(indexOfDriver()<0){
    const result=applySketchGrowthCommand(part,{id:'dimension.diameter',payload:{
      sketchId:sketch.id,entityId:circle.id,value:circle.data.diameter,name:'diameter',
    }});
    if(!result.ok)throw Error('Не удалось создать диаметр профиля');
  }
  const i=indexOfDriver();
  const driver=part.dimensions[i];
  const value=driver.type==='radius'?diameter/2:diameter;
  rebindProfileDimension(part,driver,value);
  part.dimensions[i]={...driver,value};
  circle.data.diameter=diameter;
}

/** Amend a feature in place. Preserve its identity, references and all later
 * operations, including their order. A rebuild validates the dependent solids. */
export function editOperation(part:CadPartDocument,edit:CadCommandMap['feature.editParameter']):CadCommandResult{
  const feature=part.features.find(f=>f.id===edit.featureId);
  if(!feature||!edit.values||!Object.keys(edit.values).length)throw Error('Выберите операцию и её параметр');
  const fields=new Map(operationFields(feature,part).map(field=>[field.key,field]));
  const draft={...part};
  const next={...feature.parameters};
  const patterns=new Map<string,Record<string,number>>();
  let changed=false;
  for(const [key,value] of Object.entries(edit.values)){
    const field=fields.get(key);
    if(!field||!Number.isFinite(value))throw Error('Проверьте параметры операции');
    if(field.value===value)continue;
    if(field.formula)throw Error('Размер задан формулой. Измените её в панели «Параметры».');
    if(field.unit==='count'&&!Number.isInteger(value))throw Error('Количество должно быть целым числом');
    if(field.options?!field.options.some(o=>o.value===value):
      value<(field.min??(field.signed?-100000:0))||value>(field.max??100000)||
      !value&&field.coordinate===undefined&&field.min===undefined)
      throw Error('Проверьте параметр «'+field.name+'»');
    if(field.circle)driveCircle(draft,next.sketchId,field,value);
    else if(field.pattern){
      const {id,key:property}=field.pattern;
      patterns.set(id,{...patterns.get(id),[property]:value});
    }
    else if(field.dimension||field.edge)editDimension(draft,next.sketchId,field,value);
    else if(key==='direction'){
      next.reverse=value<0;
      if(feature.type==='extrude')next.symmetric=value===0;
    }
    else if(key==='axis')next.axis=field.options?.find(o=>o.value===value)?.axis??value;
    else if(key.startsWith('hole.'))next.hole={...next.hole as object,[key.slice(5)]:value};
    else if((key==='backDistance'||key==='slopeU'||key==='slopeV')&&value===0)delete next[key];
    else next[key]=value;
    changed=true;
  }
  if(!changed)return {ok:true,changed:false};
  if(patterns.size)editPatterns(draft,next.sketchId,patterns);
  let sketch=draft.sketches.find(s=>s.id===next.sketchId);
  if(sketch&&draft.sketches!==part.sketches){
    const before=part.sketches.find(s=>s.id===next.sketchId)!;
    if(before.constraintIds.length||before.dimensionIds.length){
      // PreparedCommand checks these loops after solving all new dimensions.
      sketch={...sketch};
      refreshSketchPatterns(sketch);
    }else sketch=checkProfileEdit(before,sketch);
  }
  if(feature.type==='extrude'){
    readLimits(next);
    if(feature===part.features[0]&&hasWorkplane(part)&&
      ['slopeU','slopeV'].some(k=>next[k]!==feature.parameters[k]))
      throw Error('На грани размещены фигуры. Перед наклоном измените их опору.');
  }
  if((feature.type==='revolve'||feature.type==='cut-revolve')&&Number(next.angle)>360)
    throw Error('Укажите угол вращения до 360°');
  if(next.bottom==='cone')tipLength(1,next.bottom,next.coneAngle);
  if(next.hole){
    next.hole=holeEntries(draft,sketch,next.hole,next.end==='blind'?Number(next.distance):undefined);
  }
  const edited={...feature,parameters:next};
  if(feature.type==='extrude')rebindExtrusion(draft,feature,next);
  validateCadDocument({...draft,features:part.features.map(f=>f===feature?edited:f)});
  part.dimensions=draft.dimensions;
  part.sketches=draft.sketches;
  part.stableReferences=draft.stableReferences;
  feature.parameters=next;
  return {ok:true,changed:true};
}
