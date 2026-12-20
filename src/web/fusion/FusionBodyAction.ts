import {placeBody,type Placement} from './FusionAlign';
import {objectsOf,type Item} from '../../contracts/objects';
import {createCadUiActions,type CadUiAction} from '../CadUiAction';
import {getFusionMeasureHost} from './FusionMeasureState';
import {invalid,transform,type ObjectTool,type Options} from './FusionObjectOps';
import {nativeLabel} from './liveActions';

function locked(item:Item):boolean{
  return !!item.locked||!!item.children?.some(locked);
}
export function selectable(item:Item){
  return !item.hidden&&!item.shape?.cut&&!locked(item);
}

function source(tool:ObjectTool){
  const host=getFusionMeasureHost();
  const part=host?.app.getDocument();
  if(!host||part?.kind!=='part'||!host.app.getCommandAvailability('feature.objects').enabled)return null;
  const items=objectsOf(part);
  if(!items?.length)return null;
  return {app:host.app,part,items,tool};
}
export type BodySource=NonNullable<ReturnType<typeof source>>;

export function bodyAction(tool:ObjectTool,placement:CadUiAction,open:(value:BodySource)=>void){
  const context=source(tool);
  const reason=!placement.enabled?placement.disabledReason??'Завершите текущую команду':
    !context?'Выберите деталь с независимыми объектами ASA 3D':
    tool==='AlignCmd'&&context.items.filter(i=>!i.hidden&&!i.shape?.cut).length<2?'Для выравнивания нужны два видимых тела':
    !context.items.some(selectable)?'Покажите или разблокируйте исходные тела':
    context.app.getState().recompute.status!=='clean'?'Дождитесь успешного перестроения':undefined;
  const [action]=createCadUiActions([
    {id:tool,labelRu:nativeLabel(tool),milestone:'U2',status:'implemented',backendCommand:'feature.objects'},
  ],{[tool]:{enabled:!reason,disabledReason:reason,execute:()=>{if(context)open(context);}}});
  return action;
}

export async function applyBodies(context:BodySource,ids:ReadonlySet<string>,options:Options,plan?:Placement){
  const {tool,app,items,part}=context;
  const current=source(tool);
  if(current?.part!==part||current.items!==items||current.app!==app||app.getState().recompute.status!=='clean')
    throw Error('Документ изменился. Заново откройте команду.');
  if(items.some(item=>ids.has(item.id)&&!selectable(item)))throw Error('Проверьте выбранные тела');
  const message=invalid(tool,options);
  if(message)throw Error(message);
  if(plan&&(tool!=='AlignCmd'||!ids.has(plan.id)))throw Error('Выберите перемещаемое тело');
  const objects=plan?placeBody(items,plan):transform(items,ids,tool,options);
  const result=await app.execute({id:'feature.objects',payload:{objects}});
  if(!result.ok)throw Error(result.error?.message??'Не удалось изменить тела');
  if(app.getDocument()!==part)throw Error('Документ был заменён');
  const committed=objectsOf(part);
  try{
    const rebuild=await app.execute({id:'document.rebuild',payload:{}});
    if(!rebuild.ok)throw Error(rebuild.error?.message??'Проверьте параметры операции');
  }catch(error){
    if(app.getDocument()===part&&objectsOf(part)===committed){
      const undo=app.discardLastChange?await app.discardLastChange():await app.undo();
      if(!undo.ok)throw Error('Не удалось перестроить модель. Отмените изменение.');
    }
    throw error;
  }
}
