import {useLayoutEffect,useRef} from 'react';
import type {CadFeature,CadPartDocument} from '../../contracts/document';
import {StepPreview} from './StepPreview';

export function StepViewport({part,index,revision,pending,choose,final,whole}:{
  part:Readonly<CadPartDocument>;index:number;revision:number;pending:boolean;
  choose(f:CadFeature):void;final:boolean;whole(value:boolean):void;
}){
  const steps=part.features,step=steps[index];
  const list=useRef<HTMLOListElement>(null);
  useLayoutEffect(()=>{
    list.current?.querySelector('[aria-current=step]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[index,revision]);
  return (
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
  );
}
