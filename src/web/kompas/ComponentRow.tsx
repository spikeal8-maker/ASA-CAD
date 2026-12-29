import { useEffect, useState } from 'react';
import type { CadAssemblyOccurrence, CadTransform } from '../../contracts/document';
import type { ComponentEdit } from '../../contracts/commands';

const axes=['X','Y','Z'] as const;
export const validPoint=(values:string[])=>values.every(n=>n.trim()&&Number.isFinite(Number(n)));
export const point=(values:string[])=>values.map(Number) as [number,number,number];

export function Coordinates({values,set}:{values:string[];set(xyz:string[]):void}){
  return <div className="kd-axis-inputs" role="group" aria-label="Координаты в миллиметрах">
    {axes.map((axis,i)=><label key={axis}>{axis}<input type="number" step="any" value={values[i]}
      onChange={e=>set(values.map((v,j)=>j===i?e.target.value:v))}/></label>)}
    <span>мм</span>
  </div>;
}

// Present a single equivalent orientation about the origin. The document
// retains the original full-precision quaternion, including after a reopen.
function orientation([x,y,z,w]:CadTransform['rotationQuaternion']){
  const magnitude=Math.hypot(x,y,z);
  if(magnitude<1e-12)return '';
  const degrees=2*Math.atan2(magnitude,Math.abs(w))*180/Math.PI;
  const vector=[x,y,z].map(v=>Math.round(v/magnitude*(w<0?-1:1)*100)/100);
  const axis=axes.find((_,i)=>Math.abs(vector[i])===1&&vector.filter(Boolean).length===1);
  return Math.round(degrees*100)/100+'° · '+(axis?(vector.includes(-1)?'−':'')+axis:'ось ('+vector.join(', ')+')');
}

type Props={item:CadAssemblyOccurrence;index:number;disabled:boolean;linked?:boolean;pin?():void;
  edit(change:ComponentEdit):Promise<void>;review?:()=>void};

export function ComponentRow({item,index,disabled,edit,review,linked,pin}:Props){
  const {id,transform}=item;
  const [open,setOpen]=useState(false);
  const [coords,setCoords]=useState(()=>transform.translation.map(String));
  const [axis,choose]=useState<typeof axes[number]>('Z');
  const [angle,setAngle]=useState('90');
  const position=transform.translation.join(', ');
  const valid=validPoint(coords),rotation=orientation(transform.rotationQuaternion);
  useEffect(()=>{setCoords(transform.translation.map(String));},[position]);
  return <tr><td>
    <header>
      <strong>{index+1}. {item.name}</strong>
      <span>Ред. {item.source.revision}</span>
    </header>
    <p className="kd-location">
      {axes.map((a,i)=><span key={a}>{a} {+transform.translation[i].toFixed(5)}</span>)} мм
      {linked&&<span>По соединению</span>}{rotation&&<span>Поворот {rotation}</span>}{!item.visible&&<span>Скрыт</span>}
      {item.suppressed&&<span>Исключён из расчёта</span>}
    </p>
    <div className="kd-component-buttons">
      <button aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Свернуть':'Изменить'}</button>
      {pin&&<button disabled={disabled} onClick={pin}>Закрепить локальную деталь</button>}
      {review&&<button disabled={disabled} onClick={review}>Проверить редакцию</button>}
      <button disabled={disabled} onClick={()=>void edit({op:'visibility',id,visible:!item.visible})}>
        {item.visible?'Скрыть':'Показать'}
      </button>
    </div>
    {open&&<fieldset className="kd-edit-component" disabled={disabled}>
      <legend>Положение и копирование</legend>
      <Coordinates values={coords} set={setCoords}/>
      <div className="kd-component-buttons">
        <button disabled={linked||!valid} onClick={()=>void edit({op:'move',id,translation:point(coords)})}>Переместить</button>
        <button disabled={!valid} onClick={()=>void edit({op:'duplicate',id,translation:point(coords)})}>Дублировать</button>
      </div>
      <small>Для копии укажите её координаты. Ориентация и редакция сохранятся.</small>
      {linked?<small>Задайте движение в разделе «Сопряжения» или отключите соединение.</small>:<>
      <div className="kd-rotate">
        <label>Ось<select aria-label="Ось" value={axis} onChange={e=>choose(e.target.value as typeof axis)}>
          {axes.map(a=><option key={a}>{a}</option>)}
        </select></label>
        <label>Угол, °<input type="number" step="any" value={angle} onChange={e=>setAngle(e.target.value)}/></label>
        <button disabled={!Number.isFinite(Number(angle))||Number(angle)%360===0}
          onClick={()=>void edit({op:'rotate',id,axis,degrees:Number(angle)})}>Повернуть</button>
      </div>
      <small>Поворот вокруг центра координат детали по осям сборки.</small>
      <div className="kd-component-buttons">
        <button disabled={!rotation} onClick={()=>void edit({op:'resetRotation',id})}>Сбросить поворот</button>
        <button aria-label={'Удалить '+item.name} className="kd-remove-component"
          onClick={()=>void edit({op:'remove',id})}>Удалить</button>
      </div></>}
    </fieldset>}
  </td></tr>;
}
