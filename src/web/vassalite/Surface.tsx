import { useState, type PointerEvent } from 'react';
import type { createPlacement } from './Placement';
import { floor, type Frame } from '../../contracts/spatial';
import { defaultMat, type Mat } from './Workplane';

export function useSurface(tool:ReturnType<typeof createPlacement>,key:string){
  const [selecting,pick]=useState(false);
  const [plane,set]=useState<Frame>(floor);
  const [settings,show]=useState(false);
  const [mat,resize]=useState(()=>{
    try{
      const v:Mat=JSON.parse(localStorage.getItem(key)??'null');
      if(v&&[v.width,v.depth].every(n=>Number.isInteger(n)&&n>=20&&n<=1000)&&[.5,1,2,5,10].includes(v.interval))return v;
    }catch{/* Local settings optional. */}
    return defaultMat;
  });
  function reset(){set(floor);pick(false);}
  function place(e:PointerEvent){
    if(!e.isPrimary||e.button!==0||!(e.target instanceof HTMLCanvasElement))return;
    e.stopPropagation();
    const frame=tool.view.select(e.clientX,e.clientY)?.frame;
    set(frame??floor);pick(false);
  }
  function save(value:Mat){
    resize(value);show(false);
    try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Session only. */}
  }
  return {mat,save,plane,selecting,settings,show,reset,pick,place};
}
type Props={surface:ReturnType<typeof useSurface>};
export function FieldControls({surface:s}:Props){
  return <>
    {s.selecting&&<button className="a3-reading" onClick={()=>s.pick(false)}>Выберите грань · Отмена</button>}
    {s.plane!==floor&&<button className="a3-flat" onClick={s.reset}>Вернуться к XY</button>}
    <button className="a3-config" onClick={()=>s.show(!s.settings)}>Параметры поля</button>
    {s.settings&&<form className="a3-mat" onSubmit={e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      s.save({width:+form.get('width')!,depth:+form.get('depth')!,interval:+form.get('interval')!});
    }}>
      <strong>Рабочая плоскость</strong>
      <label>Ширина, мм<input type="number" name="width" required min="20" max="1000" defaultValue={s.mat.width}/></label>
      <label>Глубина, мм<input type="number" name="depth" required min="20" max="1000" defaultValue={s.mat.depth}/></label>
      <label>Клетка, мм<select aria-label="Клетка, мм" name="interval" defaultValue={s.mat.interval}>
        {[.5,1,2,5,10].map(v=><option value={v} key={v}>{v}</option>)}</select></label>
      <div><button type="button" onClick={()=>s.save(defaultMat)}>Сбросить</button>
      <button type="submit">Применить</button></div>
    </form>}
  </>;
}
