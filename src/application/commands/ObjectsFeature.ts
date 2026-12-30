import {excludedOf,objectsOf,sameObjectData,validateExcluded,validateObjects,type Item} from '../../contracts/objects';
import {validateBodyShells} from '../../contracts/construction/bodyShell';
import {rebindObjectReferences} from './ObjectReferences';
import {followPatterns} from '../../contracts/patternInstances';
import {editPathSources} from '../../contracts/patternSources';
import {validateConstructions} from '../../contracts/construction';
import type {CadCommand,CadCommandResult} from '../../contracts/commands';
import type {CadPartDocument} from '../../contracts/document';
import {createCadId,type CadFeatureId,type CadBodyId} from '../../contracts/ids';

function writableSource(part:Readonly<CadPartDocument>){
  return !part.features.some(f=>f.type==='objects'&&f.suppressed);
}
export function objectAvailability(part:Readonly<CadPartDocument>){
  // Editing controls work in millimetres. Internal section/model rebuilds
  // supply the source in its own document units, including m, cm and inch.
  return part.units==='mm'&&writableSource(part)
    ?{enabled:true}:{enabled:false,reason:part.units==='mm'?'Включите операцию «Объекты ASA 3D»':'Для фигур ASA 3D нужны миллиметры'};
}

const hasBody=(items:Item[]):boolean=>items.some(item=>item.children?hasBody(item.children):!item.shape.cut);

/** Store the resolved object tree in the same undo step as its driving edit.
 * Features following the source are part of the same model, never disposable. */
export function objectsFeature(part:CadPartDocument,command:CadCommand<'feature.objects'>,mode:'object'|'face'='object'):CadCommandResult{
  if(!Array.isArray(command.payload.objects))throw Error('Укажите список объектов');
  if(!writableSource(part))throw Error('Эта деталь не содержит редактируемых исходных фигур');
  const prior=objectsOf(part);
  const previous=excludedOf(part);
  const excluded=command.payload.excluded===undefined?previous:structuredClone(command.payload.excluded);
  const edits=command.payload.pathEdits;
  if(!edits&&prior&&sameObjectData(prior,command.payload.objects)&&sameObjectData(previous,excluded))return {ok:true,changed:false};
  const objects=structuredClone(command.payload.objects);
  const index=part.features.findIndex(f=>f.type==='objects');
  const linked=index>=0&&(index<part.features.length-1||part.stableReferences.some(r=>r.ownerFeatureId===part.features[index].id));
  // Exclusion is reversible. Never detach a wrapped inscription just because
  // its supporting cylinder is being moved to the excluded list.
  if(excluded.length&&command.payload.excluded!==undefined&&objects.length)validateObjects(objects);
  if(objects.length)validateObjects(objects,prior??[]);
  if(objects.some(o=>o.children&&(o.pattern?.templateId||o.pattern?.kind==='positions'))){
    followPatterns(objects,true);
    validateObjects(objects,prior??[]);
  }
  validateExcluded(objects,excluded);
  if(excluded.some(o=>o.children&&(o.pattern?.templateId||o.pattern?.kind==='positions'))){
    followPatterns(excluded,true);
    validateExcluded(objects,excluded);
  }
  const constructions=edits?editPathSources(part,objects,edits):part.constructions;
  if(linked&&!hasBody(objects))throw Error('Для следующих операций нужно оставить хотя бы одно исходное тело');
  if (!objects.length) {
    if(index<0)return {ok:true,changed:false};
    part.features.splice(index,1);
    if(!part.features.length)part.bodies=[];
  } else {
    const feature=part.features[index]??{type:'objects' as const,name:'Объекты ASA 3D',
      id:createCadId<CadFeatureId>('feature'),parameters:{},inputReferences:[],suppressed:false};
    const parameters:typeof feature.parameters={...feature.parameters,objects};
    if(excluded.length)parameters.excluded=excluded;
    else delete parameters.excluded;
    const features=part.features.slice();
    features[index<0?features.length:index]={...feature,parameters};
    const next={...part,features,constructions};
    if(edits)validateConstructions(next);
    else validateBodyShells(next);
    if(prior&&linked)rebindObjectReferences(part,objects,mode);
    if(edits)part.constructions=constructions;
    if(index<0){
      part.features.push(feature);
      if(!part.bodies.length)part.bodies.push({id:createCadId<CadBodyId>('body'),name:'Объекты',visible:true});
    }
    feature.parameters=parameters;
  }
  return {ok:true,changed:true};
}
