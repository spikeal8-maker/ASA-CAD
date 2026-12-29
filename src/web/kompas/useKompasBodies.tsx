import {useCallback,useState} from 'react';
import type {CadUiAction} from '../CadUiAction';
import {bodyAction,type BodySource} from '../fusion/FusionBodyAction';
import {FusionBodyDialog} from '../fusion/FusionBodyDialog';
import type {ObjectTool} from '../fusion/FusionObjectOps';
import {useSelectionEdits} from '../fusion/SelectionEdits';
import type {EditId} from '../fusion/SelectionIds';
import {objectsOf} from '../../contracts/objects';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import {selectable} from '../fusion/FusionBodyAction';
import {KompasPattern} from './KompasPattern';
import {patterns,type CopyId} from './patternCopies';

type Entry={tool:ObjectTool;label:string;copyOnly?:boolean};
const commands:Record<string,Entry>={
  'part.scale':{tool:'ModifyScale',label:'Масштабировать'},
  'part.moveObjects':{tool:'FusionMoveCommand',label:'Изменить положение'},
  'part.copyObjects':{tool:'FusionMoveCommand',label:'Копировать объекты',copyOnly:true},
  'part.pattern.grid':{tool:'PatternRectangular',label:'Массив по сетке'},
  'part.pattern.circular':{tool:'PatternCircular',label:'Массив по концентрической сетке'},
  'part.pattern.mirror':{tool:'MirrorCommand',label:'Зеркальный массив'},
};
const sharedEdits:Record<string,EditId>={
  'part.boolean':'FusionCombineCommand',
  'part.splitBody':'FusionSplitBodyCommand',
  'part.deleteBody':'FusionDeleteCommand',
  'part.toMesh':'ParaMeshTessellateCommand',
  'part.material':'PhysicalMaterialCommand',
  'part.pattern.path':'PatternOnPath',
};

/** Both menus and the ribbon use the same source operation and undo frame as Fusion. */
export function useKompasBodies(get:(id:string)=>CadUiAction,blocked:boolean){
  const [dialog,open]=useState<{context:BodySource;entry:Entry}>();
  const [pattern,show]=useState<{context:BodySource;id:CopyId}>();
  const shared=useSelectionEdits(blocked,get);
  const close=useCallback(()=>open(undefined),[]);
  const action=useCallback((id:string)=>{
    if(Object.hasOwn(sharedEdits,id)){
      const command=shared.action(sharedEdits[id]);
      return {...command,id,label:get(id).label};
    }
    if(Object.hasOwn(patterns,id)){
      const key=id as CopyId;
      const base=bodyAction('PatternRectangular',get('part.box'),context=>show({context,id:key}));
      if(base.enabled&&key==='part.pattern.sample'){
        const doc=getFusionMeasureHost()?.app.getDocument();
        const items=doc?.kind==='part'?objectsOf(doc)?.filter(selectable):null;
        if(!items?.some(item=>item.children&&item.pattern)||items.length<2)
          return {...base,id,label:patterns[key],enabled:false,disabledReason:'Нужны массив и ещё одно исходное тело'};
      }
      return {...base,id,label:patterns[key]};
    }
    if(!Object.hasOwn(commands,id))return get(id);
    const entry=commands[id];
    const body=bodyAction(entry.tool,get('part.box'),context=>open({context,entry}));
    return {...body,id,label:entry.label};
  },[get,shared.action]);
  return {action,bodyDialog:<>
    {dialog&&<FusionBodyDialog context={dialog.context}
      label={dialog.entry.label} copyOnly={dialog.entry.copyOnly} close={close}/>}
    {pattern&&<KompasPattern {...pattern} close={()=>show(undefined)}/>}
    {shared.dialog}
  </>};
}
