import {createPortal} from 'react-dom';
import {ProfileEditor} from './vassalite/ProfileEditor';
import {StepSheet} from './history/StepSheet';
import {createContext, useState, type PropsWithChildren} from 'react';
import type {CadFeature, CadPartDocument} from '../contracts/document';
import {useFusionMeasureHost} from './fusion/FusionMeasureState';
import {canEditOperation, OperationParameters} from './OperationParameters';
import {SourceObjectsEditor} from './SourceObjectsEditor';

type Editors = {
  id?: CadFeature['id'];
  canEdit(feature:CadFeature): boolean;
  open(feature:CadFeature): void;
  history?: (id?:string,entity?:string)=>void;
};
export const AdditionalEditors = createContext<Editors | null>(null);

/** One modal per document shared by the tree, browser and timeline. */
export function FeatureEditorScope({part,children}:PropsWithChildren<{part:Readonly<CadPartDocument>}>) {
  const host = useFusionMeasureHost();
  const [dialog,show] = useState<{feature:CadFeature;epoch:number;session:number}>();
  const close = () => show(undefined);
  const app = host?.app;
  const [history,openSteps]=useState<{id?:string;entity?:string;doc:string;session:number}>();
  const visible=history&&history.session===host?.registrationId&&history.doc===part.documentId;
  const feature = dialog && host && dialog.epoch===host.documentEpoch && dialog.session===host.registrationId
    ? dialog.feature : undefined;
  function canEdit(f:CadFeature) {
    if(!app || feature || f.suppressed || host?.state.recompute.status!=='clean')return false;
    return f.type==='objects' ? app.getCommandAvailability('feature.objects').enabled : canEditOperation(f,part);
  }
  function open(f:CadFeature) {
    if(!host || host.app.getDocument()!==part || !canEdit(f))return;
    show({feature:f,epoch:host.documentEpoch,session:host.registrationId});
  }
  const sketch=visible&&(part.sketches.find(s=>s.id===history.id)??(!part.features.length?part.sketches[0]:undefined));
  const manage=host&&!feature&&(part.features.length||part.sketches.length)&&host.state.recompute.status==='clean'
    ?(id?:string,entity?:string)=>openSteps({id,entity,doc:part.documentId,session:host.registrationId}):undefined;
  return <AdditionalEditors.Provider value={{id:feature?.id,canEdit,open,history:manage}}>
    {children}
    {visible&&app&&createPortal(sketch
      ?<ProfileEditor app={app} doc={part} sketch={sketch} entity={history.entity} close={()=>openSteps(undefined)}/>
      :<StepSheet app={app} part={part} start={history.id}
      close={()=>openSteps(undefined)}/>,document.body)}
    {feature && app && (feature.type==='objects'
      ? <SourceObjectsEditor app={app} part={part} close={close}/>
      : <OperationParameters app={app} part={part} feature={feature} close={close}/>)}
  </AdditionalEditors.Provider>;
}
