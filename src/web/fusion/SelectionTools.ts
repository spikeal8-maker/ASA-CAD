import {useSyncExternalStore} from 'react';
import {createCadUiActions} from '../CadUiAction';
import {nativeLabel} from './liveActions';
import {navigation} from './navigation';
import {allKinds} from './SelectionGeometry';
import {invert,openQuery,patch,priority,snapshot,subscribeSelection} from './SelectionState';

import {tools,type Tool} from './SelectionIds';
export {isSelectionTool} from './SelectionIds';

export function useFusionSelectionActions(sketch:boolean){
  const state=useSyncExternalStore(subscribeSelection,snapshot);
  return (id:Tool)=>{
    const value=tools[id];
    const reason=sketch?'Завершите эскиз для выбора тел':!state.ready?'Завершите команду и покажите модель':undefined;
    const checked=state.mode===value||state.query===value||(state.kinds.length===1&&state.kinds[0]===value);
    const execute=()=>{
      if(!snapshot().ready||sketch)return;
      navigation.setMode('select');
      if(value==='invert')invert();
      else if(value==='body'||value==='face'||value==='edge')priority(checked?allKinds:[value]);
      else if(value==='free'||value==='window'||value==='paint'){
        patch({mode:checked?null:value,query:null,preview:null,volume:undefined});
      }else openQuery(value);
    };
    return createCadUiActions([{id,labelRu:nativeLabel(id),milestone:'U2',status:'implemented',workspace:'solid'}],
      {[id]:{enabled:!reason,disabledReason:reason,checked,execute}})[0];
  };
}
