import {objectsOf} from '../../contracts/objects';
import {visibleObjects,type VisibleObject} from '../../contracts/partColor';
import type {CadRenderMesh,CadRenderModelProvider} from '../../contracts/render';
import {createCadUiActions} from '../CadUiAction';
import {getFusionMeasureHost} from './FusionMeasureState';

export const meshId='fusion.export.stl';
export const meshLabel='Экспорт 3D · STL, OBJ, STEP';
export const printId='ThreeDprintCmdDef';

function canRender(adapter:object):adapter is CadRenderModelProvider{
  return 'getRenderModel' in adapter&&typeof adapter.getRenderModel==='function';
}

// Use only the active application's accepted render model. No camera, guides,
// loose cutting tools, or unsaved preview geometry belongs in the print file.
export function meshSource(){
  const host=getFusionMeasureHost();
  const part=host?.app.getDocument();
  if(!host||part?.kind!=='part'||host.app.getState().recompute.status!=='clean'||
    !part.bodies.length||!canRender(host.adapter))return null;
  const model=host.adapter.getRenderModel(part);
  if(!model?.meshes.length)return null;
  const objects=part.features.length===1||model.objectDisplay?.isolated?objectsOf(part):undefined;
  const visible=objects?visibleObjects(objects):undefined;
  const bodies=new Map(part.bodies.filter(body=>body.visible).map(body=>[body.id,body.name]));
  const entries:{mesh:CadRenderMesh;name:string;style?:VisibleObject}[]=[];
  for(const mesh of model.meshes){
    if(mesh.bodyId&&!bodies.has(mesh.bodyId)||!bodies.size)continue;
    if(visible&&!visible.has(mesh.meshId))continue;
    const style=visible?.get(mesh.meshId);
    const name=style?.name??(mesh.bodyId&&bodies.get(mesh.bodyId))??part.title;
    entries.push({mesh,name,style});
  }
  return entries.length?{part,model,entries}:null;
}

export type MeshSource=NonNullable<ReturnType<typeof meshSource>>;
export function meshAction(sketch:boolean,open:(source:MeshSource)=>void,id=meshId){
  const source=sketch?null:meshSource();
  const [action]=createCadUiActions([
    {id,labelRu:meshLabel,milestone:'U2',status:'implemented',workspace:'solid'},
  ],{[id]:{
    enabled:!!source,
    disabledReason:sketch?'Завершите эскиз':source?undefined:'Создайте или покажите тело и дождитесь перестроения',
    execute:()=>{const current=meshSource();if(current)open(current);},
  }});
  return action;
}
