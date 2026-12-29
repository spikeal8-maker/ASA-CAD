import {useCallback,useState} from 'react';
import type {CadUiAction} from '../CadUiAction';
import {createCadUiActions} from '../CadUiAction';
import {importId} from '../exchange/useBodyExchange';
import {edits,type EditId} from './SelectionIds';
import {meshed,independent,combined,editContext,type EditContext} from './SelectionContext';
import {MeshDialog} from './MeshDialog';
import {DirectBodyDialog} from './DirectBodyDialog';
import {ConfigurationDialog} from './ConfigurationDialog';
import {ComponentDialog} from './ComponentDialog';
import {patch,snapshot} from './SelectionState';
import {SelectionEditDialog} from './SelectionEditDialog';
import {nativeLabel} from './liveActions';


export function useSelectionEdits(blocked:boolean,exchange:(id:string)=>CadUiAction){
  const [context,set]=useState<EditContext|null>(null);
  const close=useCallback(()=>set(null),[]);
  function action(id:EditId){
    const mode=edits[id],labelRu=nativeLabel(id);
    if(mode==='insert'){
      const input=exchange(importId);
      return {...input,id,label:labelRu,enabled:!blocked&&input.enabled,disabledReason:blocked?'Завершите команду':input.disabledReason};
    }
    const c=editContext(id);
    const colors=mode==='colors'||mode==='showGroups';
    const enabled=mode==='showGroups'?snapshot().groups:snapshot().colored;
    const reason=blocked?'Завершите текущую команду':
      !c?'Откройте деталь':
      c.app.getState().recompute.status!=='clean'?'Дождитесь успешного перестроения':
      mode==='removeFeatures'&&c.part.features.length<2?'Добавьте операцию к исходному телу':
      c.configure&&!c.part.features.length?'Постройте деталь для настройки конфигураций':
      c.component&&!c.add&&!c.part.bodies.length?'Постройте тело детали':
      mode==='duplicateJoints'&&!c.items.some(i=>i.children&&i.component?.anchor)?'Вставьте компонент с началом соединения':
      mode==='showGroups'&&(!c.choices.length||c.part.features.length!==1)?'Покажите отдельную сетку STL или OBJ':
      colors?!snapshot().ready?'Покажите тело':undefined:
      c.all&&!c.add?undefined:
      !c.app.getCommandAvailability('feature.objects').enabled?'Выберите деталь с исходными фигурами ASA 3D':
      c.add?undefined:
      !c.choices.length&&!c.excluded.length?mode==='separate'?'Объедините сетки с отдельными оболочками':
        c.mesh||meshed.has(mode)?'Вставьте сетку STL или OBJ':'Покажите или разблокируйте исходное тело':
      combined(mode)&&c.choices.length<2?mode==='meshCombine'?'Выберите две сетки':'Нужны два видимых исходных тела':
      (c.mesh||independent.has(mode))&&c.part.features.length!==1?'Выберите независимое тело без последующих операций':undefined;
    const backendCommand=colors||c?.component&&!c.add?undefined:mode==='material'||mode==='library'?'feature.material':
      mode==='section'?'feature.construction':mode==='removeFeatures'?'feature.remove':
      c?.configure?'feature.configure':c?.all&&!c.add?'part.color':'feature.objects';
    return createCadUiActions([{id,labelRu,status:'implemented',milestone:'U2',backendCommand}],{
      [id]:{enabled:!reason,disabledReason:reason,checked:colors&&enabled,execute:()=>{
        if(reason)return;
        if(colors){patch(mode==='showGroups'?{groups:!snapshot().groups}:{colored:!snapshot().colored});return;}
        const active=editContext(id);
        if(active&&active.part===c?.part&&active.app===c.app)set(active);
      }},
    })[0];
  }
  const Dialog=context?.mesh?MeshDialog:context?.configure?ConfigurationDialog:context?.component?ComponentDialog:
    context?.mode==='direct'?DirectBodyDialog:SelectionEditDialog;
  return {action,dialog:context&&<Dialog context={context} close={close}/>};
}
