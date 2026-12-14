import { inspect, type EditOp } from './operations';
import type { DraftController } from './useDraftCommands';

export function OperationPanel({c,op}:{c:DraftController;op:EditOp}){
  const {values:v,set,apply}=c.ops;
  const number=(key:Exclude<keyof typeof v,'axis'|'copy'|'byLength'>,name:string)=><label>{name}
    <input type="number" step="any" defaultValue={v[key]} required onChange={e=>set({...v,[key]:e.target.valueAsNumber})}/></label>;
  if(op==='copyVector'||op==='reflectLine')return <div className="kd-form">
    <strong>{!c.selected?'Выберите объект':c.points.length?'Укажите вторую точку':'Укажите первую точку'}</strong>
    {op==='reflectLine'&&<label><input type="checkbox" checked={v.copy} onChange={e=>set({...v,copy:e.target.checked})}/>Сохранить оригинал</label>}
    <button onClick={()=>c.start()}>Отмена</button></div>;
  if(['polarArray','divide','explode'].includes(op))return <form className="kd-form" onSubmit={e=>{e.preventDefault();apply(op);}}>
    {op==='polarArray'&&<>{number('ox','Центр X')}{number('oy','Центр Y')}{number('sweep','Угол массива, °')}</>}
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
  return <form className="kd-form" onSubmit={e=>{e.preventDefault();apply(op);}}>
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
      {op==='array'?<>{number('nx','Столбцов')}{number('ny','Строк')}</>:
        <label><input type="checkbox" checked={v.copy} onChange={e=>set({...v,copy:e.target.checked})}/>Оставить исходный объект</label>}
      <div className="kd-switch"><button type="submit" className="kd-primary" disabled={!c.selected}>Применить</button>
        <button type="button" onClick={()=>c.start()}>Отмена</button></div>
    </>:op!=='length' && <small>Разовое изменение геометрии. Ctrl+Z отменяет всю операцию.</small>}
  </form>;
}
