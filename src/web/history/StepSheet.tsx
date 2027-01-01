import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {CadFeature} from '../../contracts/document';
import {operationFields} from '../../contracts/operationFields';
import {historyBlocker} from '../../contracts/featureHistory';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {SourceObjectsEditor} from '../SourceObjectsEditor';
import {OperationParameters} from '../OperationParameters';
import type {StepOwner} from './StepManager';
import {StepViewport} from './StepViewport';
import {MoveReview,stillCurrent,type Review} from './MoveReview';
import {MoveDestination} from './MoveDestination';
import {ProfileEditor} from '../vassalite/ProfileEditor';
import {planHistoryMove} from '../../contracts/featureHistory';

type Action='rename'|'suppress'|'restore'|'up'|'down'|'remove';
type Request={op:Action;name?:string;targetId?:CadFeature['id']};
type Props=StepOwner&{start?:string;close():void};

export function StepSheet({app,part,busy,start,close}:Props){
  const [key,select]=useState(start??part.features.at(-1)?.id);
  const [revision,refresh]=useState(0);
  const [edit,show]=useState<'parameters'|'profile'>();
  const [review,check]=useState<Review>();
  const [pending,wait]=useState(false);
  const [confirm,ask]=useState(false);
  const [notice,report]=useState('');
  const [draft,rename]=useState<string>();
  const [final,whole]=useState(false);
  const locked=useRef(false);
  const modal=useRef<HTMLDialogElement>(null);
  const steps=part.features;
  const found=steps.findIndex(f=>f.id===key);
  const index=found<0?steps.length-1:found;
  const step=steps[index];
  useLayoutEffect(()=>{
    const d=modal.current;
    d?.showModal();
    return ()=>d?.close();
  },[]);
  const plans=useMemo(()=>step&&({
    up:planHistoryMove(part,step.id,'up'),down:planHistoryMove(part,step.id,'down')
  }),[part,steps,step,revision]);
  if(!step)return null;
  const blocked=busy||pending||app.getDocument()!==part;
  const action:Action=step.suppressed?'restore':'suppress';
  const reason=(op:Action)=>op==='up'||op==='down'?(plans[op].ok?undefined:plans[op].reason)
    :historyBlocker(part,step.id,op);
  const why=reason(action);
  const startId=!plans.up.ok&&plans.up.leader;
  const leader=startId&&steps.find(f=>f.id===startId);
  const fieldCount=operationFields(step,part).length;
  const source=step.type==='objects';
  const sketch=part.sketches.find(s=>s.id===step.parameters.sketchId);
  const canEdit=!step.suppressed&&(source?app.getCommandAvailability('feature.objects').enabled:fieldCount>0);
  function choose(f:CadFeature){
    select(f.id);ask(false);rename(undefined);report('');whole(false);
  }
  async function apply({op,name,targetId}:Request){
    if(locked.current||blocked)return;
    if(op==='up'||op==='down'){
      if(review&&!stillCurrent(part,review)){
        check(undefined);report('Деталь изменилась. Проверьте порядок заново.');return;
      }
      if(!review){
        const plan=targetId===undefined?plans[op]:planHistoryMove(part,step.id,op,targetId);
        if(!plan.ok){report(plan.reason);return;}
        if(plan.review){
          report('');
          check({plan,edit:{featureId:step.id,op,targetId},before:JSON.stringify(part)});return;
        }
      }
    }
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
        :{id:'feature.history',payload:review?.edit??(op==='rename'?{featureId:step.id,op,name:name!.trim()}:{featureId:step.id,op})});
      if(!changed){report('Документ изменился. Откройте историю заново.');return;}
      if(op==='remove'&&next)choose(next);
      if(review)whole(true);
      ask(false);rename(undefined);
    }catch(error){report(error instanceof Error?error.message:'Не удалось перестроить деталь');}
    finally{check(undefined);refresh(n=>n+1);wait(false);locked.current=false;}
  }
  const done=()=>{show(undefined);refresh(n=>n+1);};
  return <dialog ref={modal} className="cad-step-sheet" aria-label="Управление операциями"
    onCancel={e=>{e.preventDefault();if(!locked.current)review?check(undefined):close();}} onKeyDown={e=>e.stopPropagation()}>
    {review?<MoveReview {...{part,review,blocked,pending}} cancel={()=>check(undefined)}
      confirm={()=>void apply({op:review.edit.op})}/>:<>
    <header><strong>Операции детали</strong><span>Шаг {index+1} из {steps.length}</span>
      <button type="button" aria-label="Закрыть операции" disabled={pending} onClick={close}>×</button></header>
    <StepViewport {...{part,index,revision,pending,choose,final,whole}}/>
    <section>
      {draft===undefined?<div className="step-title"><strong>{step.name}</strong>
        <button type="button" disabled={blocked||!!reason('rename')} onClick={()=>{rename(step.name);ask(false);report('');}}>Переименовать</button>
      </div>:<form onSubmit={e=>{e.preventDefault();void apply({op:'rename',name:draft});}}>
        <input aria-label="Название операции" autoFocus maxLength={96} required disabled={blocked} value={draft}
          onFocus={e=>e.currentTarget.select()} onChange={e=>rename(e.target.value)}/>
        <button disabled={blocked||!draft.trim()}>Готово</button>
        <button type="button" disabled={pending} onClick={()=>rename(undefined)}>Отмена</button>
      </form>}
      {sketch&&draft===undefined&&!confirm&&<button type="button" className="step-profile" disabled={blocked}
        aria-label="Изменить профиль" onClick={()=>{report('');show('profile');}}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M2 14h12M3 11l1-3 7-7 3 3-7 7-4 1zM9 3l3 3"/></svg>
        Профиль · {sketch.name}</button>}
      {draft===undefined&&!confirm&&<div className="step-actions">
        <button type="button" className="step-primary" disabled={blocked||!canEdit} onClick={()=>{report('');show('parameters');}}>
          {source?'Изменить фигуры':'Параметры'}</button>
        <button type="button" disabled={blocked||!!why} title={why} onClick={()=>void apply({op:action})}>
          {step.suppressed?'Включить':'Отключить'}</button>
        {(['up','down'] as const).map((op,i)=><button type="button" key={op} disabled={blocked||!!reason(op)}
          title={reason(op)} onClick={()=>void apply({op})}>{i?'Ниже':'Выше'}</button>)}
        <button type="button" className="step-danger" title={reason('remove')} disabled={blocked||!!reason('remove')}
          onClick={()=>{report('');ask(true);}}>Удалить</button>
      </div>}
      {draft===undefined&&!confirm&&<MoveDestination plans={plans} disabled={blocked} choose={request=>void apply(request)}/>}
      {confirm&&<div className="step-actions"><span>Удалить «{step.name}» и перестроить деталь?</span>
        <button type="button" disabled={pending} onClick={()=>ask(false)}>Отмена</button>
        <button type="button" className="step-danger" disabled={blocked} onClick={()=>void apply({op:'remove'})}>Да, удалить</button>
      </div>}
      {leader&&draft===undefined&&!confirm&&<button type="button" className="step-profile" disabled={blocked}
        onClick={()=>choose(leader)}>Перейти к началу группы · {leader.name}</button>}
      {notice?<p role="alert">{notice}</p>:pending?<p role="status">Перестроение…</p>:
        !confirm&&draft===undefined&&<StepInfo {...{why,step,canEdit}} up={!leader&&index>1?reason('up'):undefined}
          down={!leader&&index>0&&index+1<steps.length?reason('down'):undefined}/>}
    </section>
    {edit==='profile'&&sketch&&<ProfileEditor app={app} doc={part} sketch={sketch} close={done}/>}
    {edit==='parameters'&&(source?<SourceObjectsEditor app={app} part={part} close={done}/>:
      <OperationParameters app={app} part={part} feature={step} close={done}/>)}
    </>}
  </dialog>;
}

function StepInfo({why,step,canEdit,up,down}:{why?:string;step:CadFeature;canEdit:boolean;up?:string;down?:string}){
  const messages=[why,!canEdit&&!step.suppressed?'У этого шага нет редактируемых размеров.':'',
    up&&'Выше · '+up,down&&'Ниже · '+down].filter(Boolean);
  return messages.length?<small>{messages.join(' ')}</small>:null;
}
