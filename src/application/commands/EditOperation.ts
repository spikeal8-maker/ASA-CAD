import type {CadCommandMap,CadCommandResult} from '../../contracts/commands';
import {validateCadDocument,type CadPartDocument} from '../../contracts/document';
import {operationFields} from '../../contracts/operationFields';
import {validateHoleModifier} from '../../contracts/holeModifier';
import {tipLength} from '../../contracts/boreBottom';
import {analyzeSketchProfile} from '../SketchProfile';
import {rebindExtrusion,rebindProfileDimension} from './ProfileReferences';
import {applySketchGrowthCommand} from './SketchCommandHandlers';

/** Dimension a free circle once. The same driver then appears in the two
 * sketch editors and a second edit reuses its stable id. */
function driveCircle(part:CadPartDocument,sketchId:unknown,diameter:number){
  const index=part.sketches.findIndex(s=>s.id===sketchId);
  const sketch=structuredClone(part.sketches[index]);
  const circle=sketch?.entities[0];
  if(circle?.type!=='circle')throw Error('Не найдена окружность эскиза');
  part.sketches=part.sketches.slice();
  part.sketches[index]=sketch;
  part.dimensions=part.dimensions.slice();
  if(!sketch.dimensionIds.length){
    const result=applySketchGrowthCommand(part,{id:'dimension.diameter',payload:{
      sketchId:sketch.id,entityId:circle.id,value:circle.data.diameter,name:'diameter',
    }});
    if(!result.ok)throw Error('Не удалось создать диаметр профиля');
  }
  const i=part.dimensions.findIndex(d=>d.id===sketch.dimensionIds[0]);
  const driver=part.dimensions[i];
  rebindProfileDimension(part,driver,diameter);
  part.dimensions[i]={...driver,value:diameter};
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
    if(!field||!Number.isFinite(value)||!value||(!field.signed&&value<0)||Math.abs(value)>100000)
      throw Error('Проверьте параметры операции');
    if(field.value===value)continue;
    if(key==='profile.diameter')driveCircle(draft,next.sketchId,value);
    else if(key.startsWith('hole.'))next.hole={...next.hole as object,[key.slice(5)]:value};
    else next[key]=value;
    changed=true;
  }
  if(!changed)return {ok:true,changed:false};
  if((feature.type==='revolve'||feature.type==='cut-revolve')&&Number(next.angle)>360)
    throw Error('Укажите угол вращения до 360°');
  if(next.bottom==='cone')tipLength(1,next.bottom,next.coneAngle);
  if(next.hole){
    const sketch=draft.sketches.find(s=>s.id===next.sketchId);
    const profile=sketch&&analyzeSketchProfile(sketch);
    if(!profile?.ok||!profile.profile.outer.circle)throw Error('Проверьте исходную окружность отверстия');
    next.hole=validateHoleModifier(next.hole,2*profile.profile.outer.circle.radius,next.end==='blind'?Number(next.distance):undefined);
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
