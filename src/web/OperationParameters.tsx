import {useLayoutEffect,useRef,useState} from 'react';
import {commitPartEdit} from '../application/CommitSourceObjects';
import type {CadApplication} from '../contracts/application';
import type {CadFeature,CadPartDocument} from '../contracts/document';
import {operationFields} from '../contracts/operationFields';
import {editableExtrusion} from './ExtrusionHistory';
import './operationParameters.css';

export const canEditOperation=(feature:CadFeature)=>!editableExtrusion(feature)&&operationFields(feature).length>0;
type Props={app:CadApplication;part:Readonly<CadPartDocument>;feature:CadFeature;close:()=>void};

export function OperationParameters({app,part,feature,close}:Props){
  const [busy,wait]=useState(false);
  const [error,warn]=useState('');
  const [initial]=useState(()=>({id:part.documentId,parameters:JSON.stringify(feature.parameters),fields:operationFields(feature,part)}));
  const dialog=useRef<HTMLDialogElement>(null);
  const lock=useRef(false);
  useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    node.querySelector('input')?.select();
    return ()=>node.close();
  },[]);
  const id='feature.editParameter';
  async function apply(data:FormData){
    if(lock.current)return;
    const owner=app.getDocument();
    const current=owner.kind==='part'&&owner.features.find(f=>f.id===feature.id);
    if(!current||owner.kind!=='part'||owner.documentId!==initial.id||current.type!==feature.type||
       JSON.stringify(current.parameters)!==initial.parameters||
       JSON.stringify(operationFields(current,owner))!==JSON.stringify(initial.fields)){
      warn('Деталь изменилась. Выберите операцию заново.');
      return;
    }
    const values=Object.fromEntries(initial.fields.map(field=>[field.key,Number(data.get(field.key))]));
    lock.current=true;wait(true);warn('');
    try{
      if(await commitPartEdit(app,owner,{id,payload:{featureId:current.id,values}}))close();
      else warn('Открыт другой документ. Выберите операцию заново.');
    }catch(e){warn(e instanceof Error?e.message:'Не удалось перестроить деталь');}
    finally{lock.current=false;wait(false);}
  }
  return <dialog ref={dialog} className="cad-operation-edit" aria-label="Параметры операции"
    data-operation={feature.type} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={e=>{e.preventDefault();void apply(new FormData(e.currentTarget));}}>
      <header>{feature.name}</header>
      <fieldset disabled={busy}>
        {initial.fields.map(field=><label key={field.key}>
          <span>{field.name}</span>
          <input type="number" step="any" name={field.key} aria-label={field.name}
            defaultValue={field.value} required/>
          <small>{field.angle?'°':part.units==='mm'?'мм':part.units}</small>
        </label>)}
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} onClick={close}>Отмена</button>
        <button type="submit" data-command-id={id} disabled={busy||!app.getCommandAvailability(id).enabled}>
          {busy?'Перестроение…':'Применить'}</button>
      </footer>
    </form>
  </dialog>;
}
