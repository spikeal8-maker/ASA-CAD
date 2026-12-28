import {useCallback,useState} from 'react';
import type {CadUiAction} from '../CadUiAction';
import {bodyAction,type BodySource} from '../fusion/FusionBodyAction';
import {FusionBodyDialog} from '../fusion/FusionBodyDialog';
import type {ObjectTool} from '../fusion/FusionObjectOps';

type Entry={tool:ObjectTool;label:string;copyOnly?:boolean};
const commands:Record<string,Entry>={
  'part.scale':{tool:'ModifyScale',label:'Масштабировать'},
  'part.moveObjects':{tool:'FusionMoveCommand',label:'Изменить положение'},
  'part.copyObjects':{tool:'FusionMoveCommand',label:'Копировать объекты',copyOnly:true},
  'part.pattern.grid':{tool:'PatternRectangular',label:'Массив по сетке'},
  'part.pattern.circular':{tool:'PatternCircular',label:'Массив по концентрической сетке'},
  'part.pattern.mirror':{tool:'MirrorCommand',label:'Зеркальный массив'},
};

/** Both menus and the ribbon use the same source operation and undo frame as Fusion. */
export function useKompasBodies(get:(id:string)=>CadUiAction){
  const [dialog,open]=useState<{context:BodySource;entry:Entry}>();
  const close=useCallback(()=>open(undefined),[]);
  const action=useCallback((id:string)=>{
    if(!Object.hasOwn(commands,id))return get(id);
    const entry=commands[id];
    const shared=bodyAction(entry.tool,get('part.box'),context=>open({context,entry}));
    return {...shared,id,label:entry.label};
  },[get]);
  return {action,bodyDialog:dialog&&<FusionBodyDialog context={dialog.context}
    label={dialog.entry.label} copyOnly={dialog.entry.copyOnly} close={close}/>};
}
