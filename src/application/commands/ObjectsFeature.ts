import {objectsOf,validateObjects} from '../../contracts/objects';
import type {CadCommand,CadCommandResult} from '../../contracts/commands';
import type {CadPartDocument} from '../../contracts/document';
import {createCadId,type CadFeatureId,type CadBodyId} from '../../contracts/ids';

/** Store the resolved object tree in the same undo step as its driving edit. */
export function objectsFeature(part:CadPartDocument,command:CadCommand<'feature.objects'>):CadCommandResult{
  const objects=structuredClone(command.payload.objects);
  if(!Array.isArray(objects))throw Error('Укажите список объектов');
  if (!objects.length) {
    if(!part.features.length)return {ok:true,changed:false};
    part.features=[];
    part.bodies=[];
  } else {
    validateObjects(objects,objectsOf(part)??[]);
    if(!part.features.length) {
      part.features.push({type:'objects',name:'Объекты ASA 3D',id:createCadId<CadFeatureId>('feature'),
        parameters:{},inputReferences:[],suppressed:false});
      part.bodies.push({id:createCadId<CadBodyId>('body'),name:'Объекты',visible:true});
    }
    part.features[0].parameters={objects};
  }
  return {ok:true,changed:true};
}
