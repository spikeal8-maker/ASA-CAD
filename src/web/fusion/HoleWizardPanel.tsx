import React,{useEffect,useSyncExternalStore} from 'react';
import {action} from './liveActions';
import {holeWizard,type HoleState} from './HoleWizard';
import './holeWizard.css';
import type {HoleVariantKind} from './HoleVariants';
import {LiveIcon} from './LiveIcon';

const steps=[
 {id:'support',label:'Опора'},
 {id:'circle',label:'Окружность'},
 {id:'finish',label:'Эскиз'},
 {id:'cut',label:'Вырез'},
] as const;
const kindLabel=(kind:HoleVariantKind)=>kind==='counterbore'
 ?'Отверстие с цековкой'
 :kind==='countersink'
 ?'Отверстие с зенковкой'
 :'Простое отверстие';
const cutLabel=(kind:HoleVariantKind)=>kind==='counterbore'
 ?'Вырезать с цековкой'
 :kind==='countersink'
 ?'Вырезать с зенковкой'
 :'Вырезать сквозь тело';
function HoleField({label,field,value,unit,onChange}:{
 label:string;field:'counterboreDiameter'|'counterboreDepth'|'countersinkDiameter'|'countersinkAngle';
 value:number;unit:string;onChange:(value:number)=>void;
}){
 return <label className="live-param-row"><span>{label}</span><div>
  <input type="number" inputMode="decimal" step="any" aria-label={label} data-hole-field={field}
   value={Number.isFinite(value)?value:''}
   onChange={e=>onChange(e.target.value===''?NaN:Number(e.target.value))}/>
  <small>{unit}</small>
 </div></label>;
}
// The same fields move into the cut sheet on narrow screens. Both placements
// read the wizard store, including when the device rotates during an edit.
const narrow=typeof matchMedia==='function'?matchMedia('(max-width:900px)'):null;
const watchWidth=(notify:()=>void)=>{
 narrow?.addEventListener('change',notify);
 return ()=>narrow?.removeEventListener('change',notify);
};
const useNarrow=()=>useSyncExternalStore(watchWidth,()=>!!narrow?.matches,()=>false);
export function HoleWizardPanel({state,activeCommand,cancelActive,clearCutError}:{
 state:HoleState;activeCommand:string|null;cancelActive():void;clearCutError?:()=>void;
}){
 const compact=useNarrow();
 const step=state.stage==='complete'?4:steps.findIndex(s=>s.id===state.stage);
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||holeWizard.snapshot().stage==='idle')return;
   event.preventDefault();event.stopPropagation();
   holeWizard.dismiss(cancelActive);
  };
  document.addEventListener('keydown',key,true);
  return ()=>document.removeEventListener('keydown',key,true);
 },[cancelActive]);
 if(compact&&activeCommand==='part.cutExtrude'&&state.stage==='cut')return null;
 const primary=(label:string,execute:()=>boolean,id:string,invalid?:string|null)=>{
  const available=action(id);
  const disabled=!!activeCommand||!available?.enabled||!!invalid;
  return {
   label,execute,disabled,
   title:disabled
    ?(activeCommand?'Дождитесь завершения активной команды':invalid??available?.disabledReason??'Команда недоступна')
    :label,
  };
 };
 const button=state.stage==='circle'
  ? primary('Нарисовать окружность',()=>holeWizard.beginCircle(),'sketch.circle')
  :state.stage==='finish'
  ? primary('Завершить эскиз',()=>holeWizard.finishSketch(),'sketch.finish')
  :state.stage==='cut'
  ? primary(cutLabel(state.variant.kind),()=>holeWizard.beginCut(),'part.cutExtrude',state.holeError)
  :null;
 const kind=state.variant.kind;
 return <aside className="live-hole-wizard" role="region" aria-label="Мастер отверстия" data-hole-stage={state.stage} data-hole-kind={kind}>
  <header><LiveIcon id="FusionHoleCommand" size={27}/><div><strong>Отверстие</strong><small>{kindLabel(kind)}</small></div><button type="button" aria-label="Закрыть мастер отверстия" onClick={()=>holeWizard.dismiss(cancelActive)}>×</button></header>
  <div className="hole-steps">{steps.map((s,i)=><span key={s.id} data-hole-step={s.id} className={i===step?'current':i<step?'passed':''}>{i+1}. {s.label}</span>)}</div>
  {state.stage!=='complete'&&<HoleOptions state={state} clearCutError={clearCutError}/>}
  {state.stage==='support'&&<p>Эскиз откроется сразу после выбора грани.</p>}
  {state.stage==='circle'&&<p>Укажите центр окружности на эскизе и задайте диаметр.</p>}
  {state.stage==='finish'&&<><p>Все окружности получат общую обработку входа.</p>
    <button type="button" className="hole-add" disabled={!!activeCommand||!action('sketch.circle')?.enabled}
      onClick={()=>holeWizard.beginCircle()}>Ещё окружность</button></>}
  {state.stage==='cut'&&<p>Выберите вырез «Через всё» или «На глубину».</p>}
  {state.stage==='complete'&&<p className="hole-done">{kindLabel(kind)} создано. Результат доступен в дереве модели и истории построения.</p>}
  <div role="status" className="hole-status">{state.message}</div>
  {button&&<button className="hole-primary" type="button" onClick={()=>{void button.execute();}} disabled={button.disabled} title={button.title}>{button.label}</button>}
  {state.stage==='complete'&&<button className="hole-primary" type="button" onClick={()=>holeWizard.dismiss()}>Готово</button>}
 </aside>;
}

export function HoleOptions({state,clearCutError,inline=false}:{
 state:HoleState;clearCutError?:()=>void;inline?:boolean;
}){
 const compact=useNarrow();
 if(inline&&!compact)return null;
 const kind=state.variant.kind;
 const change=(field:'counterboreDiameter'|'counterboreDepth'|'countersinkDiameter'|'countersinkAngle',value:number)=>{
  holeWizard.setHoleField(field,value);
  clearCutError?.();
 };
 return <div className="hole-options" role="group" aria-label="Параметры отверстия">
   <label className="live-param-row"><span>Тип</span><div>
    <select aria-label="Тип отверстия" data-hole-field="holeKind" value={kind} onChange={e=>{holeWizard.setHoleKind(e.target.value as HoleVariantKind);clearCutError?.();}}>
     <option value="simple">Простое</option>
     <option value="counterbore">С цековкой</option>
     <option value="countersink">С зенковкой</option>
    </select>
   </div></label>
   {kind==='counterbore'&&<>
    <HoleField label="Диаметр цековки" field="counterboreDiameter" value={state.variant.counterboreDiameter} unit="мм" onChange={v=>change('counterboreDiameter',v)}/>
    <HoleField label="Глубина цековки" field="counterboreDepth" value={state.variant.counterboreDepth} unit="мм" onChange={v=>change('counterboreDepth',v)}/>
   </>}
   {kind==='countersink'&&<>
    <HoleField label="Диаметр зенковки" field="countersinkDiameter" value={state.variant.countersinkDiameter} unit="мм" onChange={v=>change('countersinkDiameter',v)}/>
    <HoleField label="Угол зенковки" field="countersinkAngle" value={state.variant.countersinkAngle} unit="°" onChange={v=>change('countersinkAngle',v)}/>
   </>}
   {!inline&&state.holeError&&<p role="alert" className="live-param-error hole-error">{state.holeError}</p>}
 </div>;
}
