import {excludedOf,objectsOf,sameObjectData,validateExcluded,validateObjects,type Item} from '../../contracts/objects';
import {rebindObjectReferences} from './ObjectReferences';
import {followPatterns} from '../../contracts/patternInstances';
import {editPathSources} from '../../contracts/patternSources';
import {validateConstructions} from '../../contracts/construction';
import type {CadCommand,CadCommandResult} from '../../contracts/commands';
import type {CadPartDocument} from '../../contracts/document';
import {createCadId,type CadFeatureId,type CadBodyId} from '../../contracts/ids';

function writableSource(part:Readonly<CadPartDocument>){
  const first=part.features[0];
  return !first||first.type==='objects'&&!first.suppressed;
}
export function objectAvailability(part:Readonly<CadPartDocument>){
  // Editing controls work in millimetres. Internal section/model rebuilds
  // supply the source in its own document units, including m, cm and inch.
  return part.units==='mm'&&writableSource(part)
    ?{enabled:true}:{enabled:false,reason:'Для независимых объектов создайте новую деталь'};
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
  const linked=part.features.length>1||part.stableReferences.length>0;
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
  if(edits){
    const constructions=editPathSources(part,objects,edits);
    validateConstructions({...part,constructions});
    part.constructions=constructions;
  }
  if(linked&&!hasBody(objects))throw Error('Для следующих операций нужно оставить хотя бы одно исходное тело');
  if (!objects.length) {
    if(!part.features.length)return {ok:true,changed:false};
    part.features=[];
    part.bodies=[];
  } else {
    if(prior&&linked)rebindObjectReferences(part,objects,mode);
    if(!part.features.length) {
      part.features.push({type:'objects',name:'Объекты ASA 3D',id:createCadId<CadFeatureId>('feature'),
        parameters:{},inputReferences:[],suppressed:false});
      part.bodies.push({id:createCadId<CadBodyId>('body'),name:'Объекты',visible:true});
    }
    part.features[0].parameters={...part.features[0].parameters,objects};
    if(excluded.length)part.features[0].parameters.excluded=excluded;
    else delete part.features[0].parameters.excluded;
  }
  return {ok:true,changed:true};
}
