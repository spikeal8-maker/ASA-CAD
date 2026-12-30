import React from 'react';
import { ExtrudeProfilePicker } from '../ExtrudeProfilePicker';
import './extrusion.css';
import type {ParameterPanelProps} from '../ParameterPanel';
import {action,run} from './liveActions';
import {holeVariantError} from './HoleVariants';
import type {HoleState} from './HoleWizard';
import {HoleOptions} from './HoleWizardPanel';

function Field({name,children}:{name:string;children:React.ReactNode}){
 return <label className="live-param-row"><span>{name}</span><div>{children}</div></label>;
}
function Numeric({name,value,onChange,unit='мм'}:{name:string;value:number;onChange:(n:number)=>void;unit?:string}){
 return <Field name={name==='Расстояние'?'Высота':name}><input type="number" inputMode="decimal" step="any" aria-label={name} value={Number.isFinite(value)?value:''} onChange={e=>onChange(e.target.value===''?NaN:Number(e.target.value))}/><small>{unit}</small></Field>;
}

/** Fusion Extrude / Cut / Fillet panel body bound to the shared Part controls. */
export function solidFeatureParameters(p:ParameterPanelProps,id:'part.extrude'|'part.cutExtrude'|'part.fillet',holeState?:HoleState):{content:React.ReactNode;valid:boolean}{
 if(id==='part.fillet'){
  const radiusInvalid=!Number.isFinite(p.filletRadius)||p.filletRadius<=0;
  return {
   content:<><Field name="Рёбра"><span>{p.selectedPick?.kind==='edge'?'Ребро выбрано':'Выберите ребро в модели'}</span></Field><Numeric name="Радиус" value={p.filletRadius} onChange={p.setFilletRadius}/>{radiusInvalid&&<p role="alert" className="live-param-error">Радиус скругления должен быть больше 0</p>}</>,
   valid:p.selectedPick?.kind==='edge'&&!radiusInvalid,
  };
 }
 const x=p.extrude,cut=id==='part.cutExtrude',active=action(id);
 const wizardCut=cut&&!!x.profileId&&holeState?.stage==='cut'&&holeState.holeSketchId===x.profileId;
 const holeError=wizardCut?holeVariantError(holeState.variant,holeState.holeDiameter,{
  requireCircle:true,blindDistance:x.cutEnd==='blind'?x.cutDistance:undefined,
 }):null;
 const validation=cut?(holeError??x.cutValidationError):x.validationError;
 const unavailable=active?.enabled===false?active.disabledReason??'Команда недоступна':null;
 const error=validation??unavailable;
 const content=<><Field name="Эскиз"><ExtrudeProfilePicker e={x} locked={wizardCut}/></Field>
  {!cut&&<>{!x.limits?.endPlane&&<Numeric name="Расстояние" value={x.distance} onChange={x.setDistance}/>}
    {x.setLimits&&<details open={x.limits?.endPlane||x.limits?.backDistance||x.limits?.slopeU||x.limits?.slopeV?true:undefined}>
      <summary>Граница и вторая сторона</summary>
      {!x.symmetric&&<>
        <Field name="Граница"><select aria-label="Граница выдавливания" value={x.limits?.endPlane??''}
          onChange={e=>x.setLimits!({...x.limits,endPlane:e.target.value||undefined})}>
          <option value="">На расстояние</option>
          {x.stops?.map(s=><option key={s.id} value={s.id}>{s.normal?'Плоскость':'Точка'} · {s.name}</option>)}
          {!x.stops?.length&&<option disabled>Постройте плоскость или точку</option>}
        </select></Field>
        <Numeric name="Вторая сторона" value={x.limits?.backDistance??0} onChange={v=>x.setLimits!({...x.limits,backDistance:v})}/>
      </>}
      {(['slopeU','slopeV'] as const).map((field,i)=><Numeric key={field} name={'Сдвиг '+('UV'[i])} unit="мм/мм"
        value={x.limits?.[field]??0} onChange={v=>x.setLimits!({...x.limits,[field]:v})}/>)}
    </details>}
    <Field name="Направление"><select aria-label="Направление" value={x.direction} onChange={e=>x.setDirection(e.target.value as 'forward'|'reverse'|'symmetric')}><option value="forward">В одну сторону</option><option value="reverse">В обратную сторону</option><option value="symmetric">Симметрично</option></select></Field></>}
  {cut&&<><Field name={x.cutEnd==='blind'?'Способ':'Глубина'}><select aria-label="Протяжённость" value={x.cutEnd} onChange={e=>x.setCutEnd(e.target.value as 'through-all'|'blind')}><option value="through-all">Через всё</option><option value="blind">На глубину</option></select></Field>{x.cutEnd==='blind'&&<Numeric name="Глубина" value={x.cutDistance} onChange={x.setCutDistance}/>}
   {wizardCut&&<HoleOptions inline state={holeState} clearCutError={x.clearCutError}/>}
   <Field name="Направление"><span>{x.cutEnd==='blind'?'Внутрь тела':'В обе стороны'}</span></Field>
   {wizardCut&&holeState.variant.kind!=='simple'&&<Field name="Отверстие"><span data-hole-variant={holeState.variant.kind}>{holeState.variant.kind==='counterbore'
    ?`Цековка Ø${holeState.variant.counterboreDiameter} × ${holeState.variant.counterboreDepth} мм`
    :`Зенковка Ø${holeState.variant.countersinkDiameter} × ${holeState.variant.countersinkAngle}°`}</span></Field>}</>}
  {x.profileFields?.map(f=><Numeric key={f.key} name={f.name} value={f.value} onChange={f.set}/>)}
  <Field name="Операция"><select aria-label="Операция" disabled={wizardCut||!!x.editingId} value={cut?'cut':'new'} onChange={e=>run(e.target.value==='cut'?'part.cutExtrude':'part.extrude')}><option value="new" disabled={!action('part.extrude')?.enabled}>{x.additive?'Объединение':'Новое тело'}</option><option value="cut" disabled={!action('part.cutExtrude')?.enabled}>Вырезание</option></select></Field>{error&&<p role="alert" className="live-param-error">{error}</p>}</>;
 return {content,valid:!validation&&!unavailable&&!!x.profileId};
}
