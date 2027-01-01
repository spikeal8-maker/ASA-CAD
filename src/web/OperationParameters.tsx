import {useLayoutEffect,useRef,useState} from 'react';
import {commitPartEdit} from '../application/CommitSourceObjects';
import type {CadApplication} from '../contracts/application';
import type {CadFeature,CadPartDocument} from '../contracts/document';
import {operationFields} from '../contracts/operationFields';
import type {CadCommandMap} from '../contracts/commands';
import {StepPreview} from './history/StepPreview';
import {updateDerivedValues} from './history/derivedValues';
import {FieldGroup} from './history/FieldGroup';
import {editableExtrusion} from './ExtrusionHistory';
import './operationParameters.css';

export const canEditOperation=(feature:CadFeature,part?:Readonly<CadPartDocument>)=>!editableExtrusion(feature)&&operationFields(feature,part).length>0;
type Props={app:CadApplication;part:Readonly<CadPartDocument>;feature:CadFeature;close:()=>void};

export function OperationParameters({app,part,feature,close}:Props){
  const [busy,wait]=useState(false);
  const [error,warn]=useState('');
  const [initial]=useState(()=>({id:part.documentId,parameters:JSON.stringify(feature.parameters),fields:operationFields(feature,part)}));
  const dialog=useRef<HTMLDialogElement>(null);
  const lock=useRef(false);
  const [preview,setPreview]=useState<CadCommandMap['feature.editParameter']>();
  useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    node.querySelector<HTMLInputElement>('input:not([readonly])')?.select();
    return ()=>node.close();
  },[]);
  const id='feature.editParameter';
  async function apply(data:FormData,view=false){
    if(lock.current)return;
    const owner=app.getDocument();
    const current=owner.kind==='part'&&owner.features.find(f=>f.id===feature.id);
    if(!current||owner.kind!=='part'||owner.documentId!==initial.id||current.type!==feature.type||
       JSON.stringify(current.parameters)!==initial.parameters||
       JSON.stringify(operationFields(current,owner))!==JSON.stringify(initial.fields)){
      warn('Деталь изменилась. Выберите операцию заново.');
      return;
    }
    const values=Object.fromEntries(initial.fields.filter(field=>!field.formula).map(field=>[field.key,Number(data.get(field.key))]));
    if(view){
      setPreview({featureId:current.id,values});
      warn('');
      return;
    }
    lock.current=true;wait(true);warn('');
    try{
      if(await commitPartEdit(app,owner,{id,payload:{featureId:current.id,values}}))close();
      else warn('Открыт другой документ. Выберите операцию заново.');
    }catch(e){warn(e instanceof Error?e.message:'Не удалось перестроить деталь');}
    finally{lock.current=false;wait(false);}
  }
  return <dialog ref={dialog} className="cad-operation-edit" aria-label="Параметры операции"
    onKeyDown={e=>e.stopPropagation()} data-operation={feature.type} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onChange={event=>{
      updateDerivedValues(part,initial.fields,event.currentTarget);
      setPreview(undefined);warn('');
    }}
      onSubmit={e=>{e.preventDefault();void apply(new FormData(e.currentTarget));}}>
      <header>{feature.name}</header>
      {preview&&<StepPreview part={part} edit={preview}/>}
      <fieldset disabled={busy}>
        <FieldGroup fields={initial.fields} units={part.units}/>
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} aria-pressed={!!preview} onClick={e=>{
          const form=e.currentTarget.form;
          if(preview)setPreview(undefined);
          else if(form?.reportValidity()){
            form.closest('dialog')?.scrollTo(0,0);
            void apply(new FormData(form),true);
          }
        }}>Просмотр</button>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
        <button type="submit" data-command-id={id} disabled={busy||!app.getCommandAvailability(id).enabled}>
          {busy?'Перестроение…':'Применить'}</button>
      </footer>
    </form>
  </dialog>;
}
