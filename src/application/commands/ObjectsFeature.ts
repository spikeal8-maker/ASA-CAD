import {objectsOf,sameObjectData,validateObjects,type Item} from '../../contracts/objects';
import {rebindObjectReferences} from './ObjectReferences';
import type {CadCommand,CadCommandResult} from '../../contracts/commands';
import type {CadPartDocument} from '../../contracts/document';
import {createCadId,type CadFeatureId,type CadBodyId} from '../../contracts/ids';

export function objectAvailability(part:Readonly<CadPartDocument>){
  const first=part.features[0];
  return part.units==='mm'&&(!first||first.type==='objects'&&!first.suppressed)
    ?{enabled:true}:{enabled:false,reason:'Для независимых объектов создайте новую деталь'};
}

const hasBody=(items:Item[]):boolean=>items.some(item=>item.children?hasBody(item.children):!item.shape.cut);

/** Store the resolved object tree in the same undo step as its driving edit.
 * Features following the source are part of the same model, never disposable. */
export function objectsFeature(part:CadPartDocument,command:CadCommand<'feature.objects'>,mode:'object'|'face'='object'):CadCommandResult{
  if(!Array.isArray(command.payload.objects))throw Error('Укажите список объектов');
  if(!objectAvailability(part).enabled)throw Error('Эта деталь не содержит редактируемых исходных фигур');
  const prior=objectsOf(part);
  if(prior&&sameObjectData(prior,command.payload.objects))return {ok:true,changed:false};
  const objects=structuredClone(command.payload.objects);
  const linked=part.features.length>1||part.stableReferences.length>0;
  if(objects.length)validateObjects(objects,prior??[]);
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
  }
  return {ok:true,changed:true};
}
