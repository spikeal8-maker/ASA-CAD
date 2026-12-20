import { createContext, lazy, Suspense, useContext, useState } from 'react';
import type { CadDocument } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import type { CadUiAction } from '../CadUiAction';
import { LocalEditorContext } from './LocalEditorContext';
import { LabMode } from './LabMode';

const SavePartDialog = lazy(() => import('./SavePartDialog'));
const PartSheetDialog = lazy(() => import('./PartSheetDialog'));
export const PartSheetAction = createContext<CadUiAction|null>(null);

export function usePartSheet(doc:CadDocument, model?:CadRenderModel|null) {
  const local = useContext(LocalEditorContext);
  const lab=useContext(LabMode);
  const [open,show] = useState(false);
  const [saving,saveAs] = useState(false);
  const enabled = !!(local||lab) && doc.kind==='part' && !!model?.meshes.length;
  return {
    bindings:{
      'system.saveAs':{
        enabled:doc.kind==='part', execute:()=>saveAs(true),
        disabledReason:doc.kind==='part'?undefined:'Откройте деталь',
      },
      'part.createDrawing':{
        enabled, execute:()=>show(true),
        disabledReason:enabled ? undefined : !local&&!lab ? 'Откройте проект' : 'Постройте объёмную деталь',
      },
    },
    dialog:<Suspense fallback={null}>
      {saving && doc.kind==='part' && <SavePartDialog doc={doc} close={()=>saveAs(false)}/>}
      {open && enabled && <PartSheetDialog units={doc.units} model={model!} close={()=>show(false)}/>}
    </Suspense>,
  };
}
