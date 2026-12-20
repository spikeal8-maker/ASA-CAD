import { createContext, lazy, Suspense, useContext, useState } from 'react';
import type { CadLengthUnit } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import type { CadUiAction } from '../CadUiAction';
import { LocalEditorContext } from './LocalEditorContext';

const PartSheetDialog = lazy(() => import('./PartSheetDialog'));
export const PartSheetAction = createContext<CadUiAction|null>(null);

export function usePartSheet(units:CadLengthUnit, model?:CadRenderModel|null) {
  const local = useContext(LocalEditorContext);
  const [open,show] = useState(false);
  const enabled = !!local && !!model?.meshes.length;
  return {
    binding:{
      enabled, execute:()=>show(true),
      disabledReason:enabled ? undefined : !local ? 'Откройте локальный проект' : 'Постройте объёмную деталь',
    },
    dialog:open && enabled && <Suspense fallback={null}>
      <PartSheetDialog units={units} model={model!} close={()=>show(false)}/>
    </Suspense>,
  };
}
