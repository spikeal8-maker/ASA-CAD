import {useCallback,useState} from 'react';
import type {StepExchange} from '../../contracts/importedBody';
import {createCadUiActions,type CadUiAction} from '../CadUiAction';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';
import {meshAction,meshId,type MeshSource} from '../fusion/FusionMeshExport';
import {MeshExportDialog} from '../fusion/MeshExportDialog';
import {BodyImportDialog,type ImportTarget} from './BodyImportDialog';

export const importId='system.importBodies';
export const importLabel='Импорт 3D · STL, OBJ, STEP';
export function stepExchange():StepExchange|undefined{
  const target=getFusionMeasureHost()?.adapter as Partial<StepExchange>|undefined;
  if(target?.inspectStep&&target.exportStep)return target as StepExchange;
}
function importAction(blocked:boolean,open:(target:ImportTarget)=>void){
  const host=getFusionMeasureHost(),app=host?.app;
  const part=app?.getDocument();
  const ready=app?.getCommandAvailability('feature.objects');
  const reason=blocked?'Завершите текущую команду':
    !app||part?.kind!=='part'||!ready?.enabled?ready?.reason??'Откройте деталь в миллиметрах':
    app.getState().recompute.status==='running'?'Дождитесь перестроения':undefined;
  return createCadUiActions([{
    id:importId,labelRu:importLabel,milestone:'U2',status:'implemented',backendCommand:'feature.objects',
  }],{[importId]:{enabled:!reason,disabledReason:reason,execute:()=>{
    if(!reason&&app&&part?.kind==='part')open({app,part,snapshot:JSON.stringify(part),step:stepExchange()});
  }}})[0];
}

/** One import transaction and export selection across all three editors. */
export function useBodyExchange(get:(id:string)=>CadUiAction,blocked:boolean){
  const [input,setInput]=useState<ImportTarget>();
  const [output,setOutput]=useState<MeshSource|null>(null);
  const closeExport=useCallback(()=>setOutput(null),[]);
  const closeImport=useCallback(()=>setInput(undefined),[]);
  const action=useCallback((id:string)=>id===importId?importAction(blocked,setInput):
    id===meshId||id==='system.export'?meshAction(blocked,setOutput,id):get(id),[get,blocked]);
  const dialogs=<>
    {input&&<BodyImportDialog target={input} close={closeImport} fit={()=>void get('view.fit').execute()}/>}
    {output&&<MeshExportDialog source={output} close={closeExport} step={stepExchange()}/>}
  </>;
  return {action,dialogs};
}
