import {repeatable} from '../../../contracts/drawingRepeats';
import {canPattern} from '../../../contracts/profileRecognition';
import {useState} from 'react';
import { inspect, type EditOp } from './operations';
import type { DraftController } from './useDraftCommands';

export function OperationPanel({c,op}:{c:DraftController;op:EditOp}){
  const group=c.refs.length>0;
  const [linked,link]=useState(true);
  const [intervals,steps]=useState('');
  const last=op==='array'?c.list.filter(e=>c.ops.last.includes(e.id)):[];
  const available=last.length>0&&last.length===c.ops.last.length;
  const {values:v,set,apply}=c.ops;
  const canLink=op==='array'&&!!c.sheet&&v.ny===1&&v.nx>=2&&(v.nx===2||!intervals.trim())&&canPattern(c.refs,v.x);
  const source=group&&op==='array'?c.refs:c.selected?[c.selected]:[];
  const generic=!canLink&&source.length>0&&source.every(repeatable)&&!(op==='array'&&v.nx>2&&intervals.trim());
  const association=generic&&<label><input type="checkbox" checked={linked} onChange={e=>link(e.target.checked)}/>Связать с образцом · ƒx</label>;
  const number=(key:Exclude<keyof typeof v,'axis'|'copy'|'byLength'>,name:string)=><label>{name}
    <input type="number" step="any" defaultValue={v[key]} required onChange={e=>set({...v,[key]:e.target.valueAsNumber})}/></label>;
  if(['horizontal','vertical','perpendicular','parallel','equal'].includes(op))return <div className="kd-form">
    <label><input type="checkbox" checked={c.ops.persist} onChange={e=>c.ops.bind(e.target.checked)}/>Сохранять связь отрезков · ƒx</label>
    <small>Связи можно настроить в разделе «Параметрика и история».</small>
  </div>;
  if(op==='copyVector'||op==='reflectLine')return <div className="kd-form">
    <strong>{!c.selected?'Выберите объект':c.points.length?'Укажите вторую точку':'Укажите первую точку'}</strong>
    {op==='reflectLine'&&<label><input type="checkbox" checked={v.copy} onChange={e=>set({...v,copy:e.target.checked})}/>Сохранить оригинал</label>}
    <button onClick={()=>c.start()}>Отмена</button></div>;
  if(['polarArray','divide','explode'].includes(op))return <form className="kd-form" onSubmit={e=>{e.preventDefault();
    if(op==='polarArray'&&generic&&linked)void c.ops.repeat(source,{kind:'polar',ox:v.ox,oy:v.oy,count:v.count,sweep:v.sweep});
    else apply(op);}}>
    {op==='polarArray'&&<>{number('ox','Центр X')}{number('oy','Центр Y')}{number('sweep','Угол массива, °')}{association}</>}
    {op==='divide'&&c.selected&&<strong>{inspect(c.selected)}</strong>}
    {op==='divide'&&<label>Способ деления<select value={v.byLength?'length':'equal'}
      onChange={e=>set({...v,byLength:e.target.value==='length'})}>
      <option value="equal">На равные части</option><option value="length">По длине от начала</option>
    </select></label>}
    {op==='divide'&&v.byLength?<div key="length">{number('cut','От начала, мм')}
      <small>Для дуги и окружности длина отсчитывается против часовой стрелки от исходной точки.</small></div>
      :op!=='explode'&&number('count',op==='divide'?'Число частей':'Всего позиций')}
    <button type="submit" className="kd-primary" disabled={!c.selected}>Применить</button>
    <button type="button" onClick={()=>c.start()}>Отмена</button>
  </form>;
  const move=op==='array'||op==='move';
  return <form className="kd-form" onSubmit={e=>{
    e.preventDefault();
    if(op==='array'&&generic&&linked)void c.ops.repeat(source,{kind:'grid',nx:v.nx,ny:v.ny,x:v.x,y:v.y});
    else if(op==='array')c.ops.array(source,v.nx>2?intervals:'',canLink&&linked);
    else apply(op);
  }}>
    {available&&<label><input type="checkbox" checked={group&&last.length===c.refs.length&&last.every(e=>c.refs.includes(e))}
      onChange={e=>c.arraySelection(e.target.checked?last:[])}/>Последний контур целиком ({last.length})</label>}
    {op==='array'&&<>
      <button type="button" disabled={!c.selected} onClick={()=>{
        const item=c.selected!;
        c.arraySelection(c.refs.includes(item)?c.refs.filter(e=>e!==item):[...c.refs,item]);
      }}>{c.selected&&c.refs.includes(c.selected)?'Исключить из группы':'Добавить в группу'}</button>
      {group&&<><small>Копируется только группа · {c.refs.length} шт.</small>
        <button type="button" onClick={()=>c.arraySelection([])}>Сбросить группу</button></>}
    </>}
    {op==='length'&&c.selected && <strong>{inspect(c.selected)}</strong>}
    {(op==='chamfer'||op==='fillet')&&<label>{op==='chamfer'?'Катет, мм':'Радиус, мм'}
      <input type="number" min=".001" step="any" value={c.gap} onChange={e=>c.setGap(Number(e.target.value))}/></label>}
    {['move','rotate','scale','mirror','array'].includes(op)?<>
      {move?<>{number('x','Смещение X')}{number('y','Смещение Y')}</>:<>
        {number('ox','Центр X')}{number('oy','Центр Y')}</>}
      {op==='rotate'&&number('angle','Угол, °')}{op==='scale'&&number('factor','Коэффициент')}
      {op==='mirror'&&<label>Ось<select value={v.axis} onChange={e=>set({...v,axis:e.target.value})}>
        <option value="vertical">Вертикальная</option><option value="horizontal">Горизонтальная</option>
      </select></label>}
      {op==='array'?<>{number('nx','Столбцов')}{number('ny','Строк')}
        {association}{canLink&&<label><input type="checkbox" checked={linked} onChange={e=>link(e.target.checked)}/>Связать высоту и шаг</label>}
        {v.nx>2&&<label>Разные шаги X, мм<input type="text" value={intervals} placeholder="Например, 50; 55" onChange={e=>steps(e.target.value)}/>
          <small>Через точку с запятой вместо общего смещения X. Оставьте пустым для равномерного шага.</small></label>}</>:
        <label><input type="checkbox" checked={v.copy} onChange={e=>set({...v,copy:e.target.checked})}/>Оставить исходный объект</label>}
      <div className="kd-switch"><button type="submit" className="kd-primary" disabled={!c.selected&&!group}>Применить</button>
        <button type="button" onClick={()=>c.start()}>Отмена</button></div>
    </>:op!=='length' && <small>Разовое изменение геометрии. Ctrl+Z отменяет всю операцию.</small>}
  </form>;
}
