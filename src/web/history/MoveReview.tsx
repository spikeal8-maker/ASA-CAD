import {useState} from 'react';
import {planHistoryMove,type HistoryMove} from '../../contracts/featureHistory';
import type {CadPartDocument} from '../../contracts/document';
import type {MoveEdit} from '../../application/OperationPreview';
import {StepPreview} from './StepPreview';
import './moveReview.css';

export type Review={plan:Extract<HistoryMove,{ok:true}>;edit:MoveEdit;before:string};
export function stillCurrent(part:Readonly<CadPartDocument>,{plan,edit,before}:Review){
  const next=planHistoryMove(part,edit.featureId,edit.op,edit.targetId);
  return next.ok&&JSON.stringify(part)===before&&next.order.every((id,i)=>plan.order[i]===id);
}

export function MoveReview({part,review,confirm,cancel,pending,blocked}:{
  part:Readonly<CadPartDocument>;review:Review;confirm():void;cancel():void;pending:boolean;blocked:boolean;
}){
  const [state,set]=useState('pending');
  const {plan,edit}=review;
  const source=new Map(part.features.map((f,i)=>[f.id,{name:f.name,i}]));
  const group=new Set(plan.group.map(f=>f.id)),dependent=new Set(plan.dependentIds);
  const title=plan.group[0].name;
  return <>
    <header><strong>Новый порядок операций</strong>
      <span>{edit.targetId?'Шаг '+((source.get(edit.featureId)?.i??0)+1)+' → '+(plan.order.indexOf(edit.featureId)+1):
        edit.op==='up'?'Выше':'Ниже'}</span>
      <button type="button" aria-label="Отменить перенос" disabled={pending} onClick={cancel}>×</button></header>
    <div className="cad-order-review">
      <ol aria-label="Изменения порядка">{plan.order.map((id,i)=>{
        const step=source.get(id);
        if(!step||step.i===i)return null;
        const note=id===edit.featureId?'Выбрано':dependent.has(id)?'Зависит от «'+title+'»':
          group.has(id)?'Промежуточный шаг':'Сдвиг';
        return <li key={id} data-group={group.has(id)}>
          <span>{step.i+1} → {i+1}</span><b>{step.name}</b><small>{note}</small>
        </li>;
      })}</ol>
      <StepPreview part={part} edit={edit} onState={set}/>
    </div>
    <section>
      {pending?<div role="status">Перестроение…</div>:state==='ready'?
        <div>Проверьте итоговую деталь. Внутренний порядок группы сохранится.</div>:
        state==='pending'?<div role="status">Проверяем связи и форму детали…</div>:
        <div role="alert">Перенос недоступен. Исходный порядок сохранён.</div>}
      <div className="step-actions">
        <button type="button" disabled={pending} onClick={cancel}>Отмена</button>
        <button type="button" className="step-primary" disabled={blocked||state!=='ready'} onClick={confirm}>
          Применить порядок
        </button>
      </div>
    </section>
  </>;
}
