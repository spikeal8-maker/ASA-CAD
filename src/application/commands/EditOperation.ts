import type {CadCommandMap,CadCommandResult} from '../../contracts/commands';
import {validateCadDocument,type CadPartDocument} from '../../contracts/document';
import {operationFields,type OperationField} from '../../contracts/operationFields';
import {validateHoleModifier} from '../../contracts/holeModifier';
import {tipLength} from '../../contracts/boreBottom';
import {analyzePrismProfiles,analyzeSketchProfile} from '../SketchProfile';
import {refreshSketchPatterns} from '../../contracts/sketchPatterns';
import {rebindExtrusion,rebindProfileDimension} from './ProfileReferences';
import {applySketchGrowthCommand} from './SketchCommandHandlers';
import {shiftCircleReferences} from './CircleReferences';
import {circleProfile} from './StockBoundary';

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
  const fields=operationFields(feature,part);
  const draft={...part};
  const next={...feature.parameters};
  let changed=false;
  for(const [key,value] of Object.entries(edit.values)){
    const field=fields.find(item=>item.key===key);
    if(!field||!Number.isFinite(value)||(!value&&field.coordinate===undefined)||(!field.signed&&value<0)||Math.abs(value)>100000)
      throw Error('Проверьте параметры операции');
    if(field.value===value)continue;
    if(field.circle)driveCircle(draft,next.sketchId,field,value);
    else if(key.startsWith('hole.'))next.hole={...next.hole as object,[key.slice(5)]:value};
    else next[key]=value;
    changed=true;
  }
  if(!changed)return {ok:true,changed:false};
  if(draft.sketches!==part.sketches){
    const before=analyzePrismProfiles(part.sketches.find(s=>s.id===next.sketchId)!);
    const snapshot={...draft.sketches.find(s=>s.id===next.sketchId)!};
    refreshSketchPatterns(snapshot);
    const after=analyzePrismProfiles(snapshot);
    if(before.ok&&(!after.ok||before.profiles.length!==after.profiles.length||before.profiles.some((p,i)=>
        p.outer.circle?.entityId!==after.profiles[i].outer.circle?.entityId)))
      throw Error('Проверьте размеры и центры окружностей. Контуры должны сохранять вложенность и не пересекаться.');
  }
  if((feature.type==='revolve'||feature.type==='cut-revolve')&&Number(next.angle)>360)
    throw Error('Укажите угол вращения до 360°');
  if(next.bottom==='cone')tipLength(1,next.bottom,next.coneAngle);
  if(next.hole){
    const sketch=draft.sketches.find(s=>s.id===next.sketchId);
    const profile=sketch&&analyzeSketchProfile(sketch);
    if(!sketch||!profile?.ok||!profile.profile.outer.circle)throw Error('Проверьте исходную окружность отверстия');
    // A sketch dimension may have changed without overwriting the seed geometry.
    const diameter=circleProfile(draft,sketch)?.width??2*profile.profile.outer.circle.radius;
    next.hole=validateHoleModifier(next.hole,diameter,next.end==='blind'?Number(next.distance):undefined);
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
