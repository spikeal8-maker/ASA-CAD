import {useLayoutEffect,useRef,useState} from 'react';
import type {CadFeature} from '../../contracts/document';
import {operationFields} from '../../contracts/operationFields';
import {historyBlocker} from '../../contracts/featureHistory';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {SourceObjectsEditor} from '../SourceObjectsEditor';
import {OperationParameters} from '../OperationParameters';
import type {StepOwner} from './StepManager';
import {StepPreview} from './StepPreview';

type Action='rename'|'suppress'|'restore'|'up'|'down'|'remove';
type Request={op:Action;name?:string};
type Props=StepOwner&{start?:string;close():void};

export function StepSheet({app,part,busy,start,close}:Props){
  const [key,select]=useState(start??part.features.at(-1)?.id);
  const [revision,refresh]=useState(0);
  const [edit,show]=useState(false);
  const [pending,wait]=useState(false);
  const [confirm,ask]=useState(false);
  const [notice,report]=useState('');
  const [draft,rename]=useState<string>();
  const [final,whole]=useState(false);
  const locked=useRef(false);
  const modal=useRef<HTMLDialogElement>(null);
  const list=useRef<HTMLOListElement>(null);
  const steps=part.features;
  const found=steps.findIndex(f=>f.id===key);
  const index=found<0?steps.length-1:found;
  const step=steps[index];
  useLayoutEffect(()=>{
    const d=modal.current;
    d?.showModal();
    return ()=>d?.close();
  },[]);
  useLayoutEffect(()=>{
    list.current?.querySelector('[aria-current=step]')?.scrollIntoView({block:'nearest'});
  },[index,revision]);
  if(!step)return null;
  const blocked=busy||pending||app.getDocument()!==part;
  const action:Action=step.suppressed?'restore':'suppress';
  const reason=(op:Action)=>historyBlocker(part,step.id,op);
  const why=reason(action);
  const fieldCount=operationFields(step,part).length;
  const source=step.type==='objects';
  const sketch=part.sketches.find(s=>s.id===step.parameters.sketchId);
  const canEdit=!step.suppressed&&(source?app.getCommandAvailability('feature.objects').enabled:fieldCount>0);
  function choose(f:CadFeature){
    select(f.id);ask(false);rename(undefined);report('');whole(false);
  }
  async function apply({op,name}:Request){
    if(locked.current||blocked)return;
    const message=reason(op);
    if(message){report(message);return;}
    if(app.getDocument()!==part||part.features[index]!==step){
      report('Состав детали изменился. Откройте историю ещё раз.');return;
    }
    const next=steps[index+1]??steps[index-1];
    wait(true);locked.current=true;report('');
    try{
      const changed=await commitPartEdit(app,part,op==='remove'
        ?{id:'feature.remove',payload:{ids:[step.id]}}
        :{id:'feature.history',payload:op==='rename'?{featureId:step.id,op,name:name!.trim()}:{featureId:step.id,op}});
      if(!changed){report('Документ изменился. Откройте историю заново.');return;}
      if(op==='remove'&&next)choose(next);
      ask(false);rename(undefined);
    }catch(error){report(error instanceof Error?error.message:'Не удалось перестроить деталь');}
    finally{refresh(n=>n+1);wait(false);locked.current=false;}
  }
  const done=()=>{show(false);refresh(n=>n+1);};
  return <dialog ref={modal} className="cad-step-sheet" aria-label="Управление операциями"
    onCancel={e=>{e.preventDefault();if(!locked.current)close();}} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>Операции детали</strong><span>Шаг {index+1} из {steps.length}</span>
      <button type="button" aria-label="Закрыть операции" disabled={pending} onClick={close}>×</button></header>
    <div className="step-grid">
      <ol ref={list} aria-label="Порядок операций">{steps.map((f,i)=>
        <li key={f.id}><button type="button" data-step-id={f.id} aria-current={f===step?'step':undefined}
          disabled={pending} onClick={()=>choose(f)}>
          <span>{i+1}</span><b>{f.name}</b>
          {f.suppressed&&<small>Отключено</small>}
        </button></li>)}</ol>
      <div className="step-model">
        <StepPreview key={revision} part={part} depth={final?steps.length:index+1}/>
        <div className="step-bar">
          <button type="button" aria-label="Шаг назад" disabled={!index||pending} onClick={()=>choose(steps[index-1]!)}>‹</button>
          <input type="range" min="1" max={steps.length} value={index+1} disabled={pending||steps.length===1}
            aria-label="Номер операции" onChange={e=>choose(steps[e.target.valueAsNumber-1]!)}/>
          <button type="button" aria-label="Шаг вперёд" disabled={index===steps.length-1||pending} onClick={()=>choose(steps[index+1]!)}>›</button>
          <button type="button" aria-pressed={final} disabled={pending||index===steps.length-1} onClick={()=>whole(!final)}>Итог</button>
        </div>
      </div>
    </div>
    <section>
      {draft===undefined?<div className="step-title"><strong>{step.name}</strong>
        <button type="button" disabled={blocked||!!reason('rename')} onClick={()=>{rename(step.name);ask(false);report('');}}>Переименовать</button>
      </div>:<form onSubmit={e=>{e.preventDefault();void apply({op:'rename',name:draft});}}>
        <input aria-label="Название операции" autoFocus maxLength={96} required disabled={blocked} value={draft}
          onFocus={e=>e.currentTarget.select()} onChange={e=>rename(e.target.value)}/>
        <button disabled={blocked||!draft.trim()}>Готово</button>
        <button type="button" disabled={pending} onClick={()=>rename(undefined)}>Отмена</button>
      </form>}
      {sketch&&<small>Профиль · {sketch.name}</small>}
      {draft===undefined&&!confirm&&<div className="step-actions">
        <button type="button" className="step-primary" disabled={blocked||!canEdit} onClick={()=>{report('');show(true);}}>
          {source?'Изменить фигуры':'Параметры'}</button>
        <button type="button" disabled={blocked||!!why} title={why} onClick={()=>void apply({op:action})}>
          {step.suppressed?'Включить':'Отключить'}</button>
        {(['up','down'] as const).map((op,i)=><button type="button" key={op} disabled={blocked||!!reason(op)}
          title={reason(op)} onClick={()=>void apply({op})}>{i?'Ниже':'Выше'}</button>)}
        <button type="button" className="step-danger" title={reason('remove')} disabled={blocked||!!reason('remove')}
          onClick={()=>{report('');ask(true);}}>Удалить</button>
      </div>}
      {confirm&&<div className="step-actions"><span>Удалить «{step.name}» и перестроить деталь?</span>
        <button type="button" disabled={pending} onClick={()=>ask(false)}>Отмена</button>
        <button type="button" className="step-danger" disabled={blocked} onClick={()=>void apply({op:'remove'})}>Да, удалить</button>
      </div>}
      {notice?<p role="alert">{notice}</p>:pending?<p role="status">Перестроение…</p>:
        !confirm&&draft===undefined&&<StepInfo {...{why,step,canEdit}} up={index>1?reason('up'):undefined}
          down={index>0&&index+1<steps.length?reason('down'):undefined}/>}
    </section>
    {edit&&(source?<SourceObjectsEditor app={app} part={part} close={done}/>:
      <OperationParameters app={app} part={part} feature={step} close={done}/>)}
  </dialog>;
}

function StepInfo({why,step,canEdit,up,down}:{why?:string;step:CadFeature;canEdit:boolean;up?:string;down?:string}){
  const messages=[why,!canEdit&&!step.suppressed?'У этого шага нет редактируемых размеров.':'',
    up&&'Выше · '+up,down&&'Ниже · '+down].filter(Boolean);
  return messages.length?<small>{messages.join(' ')}</small>:null;
}
