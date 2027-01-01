import {useState} from 'react';
import {createPortal} from 'react-dom';
import type {CadApplication} from '../../contracts/application';
import type {CadPartDocument} from '../../contracts/document';
import {StepSheet} from './StepSheet';
import './stepManager.css';

export type StepOwner={app:CadApplication;part:Readonly<CadPartDocument>;busy?:boolean};
export function HistoryButton({open,disabled=false,text=false}:{open():void;disabled?:boolean;text?:boolean}){
  return <button className="cad-step-launch" type="button" aria-label="Управление операциями"
    title="Управление операциями" aria-haspopup="dialog" disabled={disabled} onClick={open}>
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 5h4m4 0h10M3 12h10m4 0h4M3 19h2m4 0h12"/>
      <circle cx="9" cy="5" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="19" r="2"/>
    </svg>{text&&'Управление операциями'}
  </button>;
}

export function useStepManager(props:StepOwner){
  const [selection,show]=useState<{id?:string}>();
  const open=(id?:string)=>show({id});
  const manager=props.part.features.length>0&&<>
    <HistoryButton text disabled={props.busy} open={()=>open()}/>
    {selection&&createPortal(<StepSheet {...props} key={props.part.documentId} start={selection.id}
      close={()=>show(undefined)}/>,document.body)}
  </>;
  return {manager,open};
}
