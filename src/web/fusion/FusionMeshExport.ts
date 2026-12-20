import {objectsOf,type Item} from '../../contracts/objects';
import type {CadRenderMesh,CadRenderModelProvider} from '../../contracts/render';
import {createCadUiActions} from '../CadUiAction';
import {getFusionMeasureHost} from './FusionMeasureState';

export const meshId='fusion.export.stl';
export const meshLabel='Сохранить как сетку (STL)';
export const printId='ThreeDprintCmdDef';

function canRender(adapter:object):adapter is CadRenderModelProvider{
  return 'getRenderModel' in adapter&&typeof adapter.getRenderModel==='function';
}

function visibleObjects(nodes:Item[],visible=new Map<string,string>()){
  for(const item of nodes){
    if(item.hidden||item.shape?.cut)continue;
    if(item.children&&item.mode==='group')visibleObjects(item.children,visible);
    else visible.set(item.id,item.name);
  }
  return visible;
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
  const objects=part.features.length===1?objectsOf(part):undefined;
  const visible=objects?visibleObjects(objects):undefined;
  const bodies=new Map(part.bodies.filter(body=>body.visible).map(body=>[body.id,body.name]));
  const entries:{mesh:CadRenderMesh;name:string}[]=[];
  for(const mesh of model.meshes){
    if(mesh.bodyId&&!bodies.has(mesh.bodyId)||!bodies.size)continue;
    if(visible&&!visible.has(mesh.meshId))continue;
    const name=visible?.get(mesh.meshId)??(mesh.bodyId&&bodies.get(mesh.bodyId))??part.title;
    entries.push({mesh,name});
  }
  return entries.length?{part,model,entries}:null;
}

export type MeshSource=NonNullable<ReturnType<typeof meshSource>>;
export function meshAction(sketch:boolean,open:(source:MeshSource)=>void){
  const source=sketch?null:meshSource();
  const [action]=createCadUiActions([
    {id:meshId,labelRu:meshLabel,milestone:'U2',status:'implemented',workspace:'solid'},
  ],{[meshId]:{
    enabled:!!source,
    disabledReason:sketch?'Завершите эскиз':source?undefined:'Создайте или покажите тело и дождитесь перестроения',
    execute:()=>{const current=meshSource();if(current)open(current);},
  }});
  return action;
}
