import { letteringHeights, type Lettering } from '../../../contracts/drawingText';

export function LetteringForm({format,change,max=40,rotation=false,align=true}:{
  format:Lettering; change:(value:Lettering)=>void; max?:number; rotation?:boolean; align?:boolean;
}) {
  return <>
    <label>Шрифт<select value={format.face??'B'} onChange={e=>change({...format,face:e.target.value as Lettering['face']})}>
      <option value="B">АСА Б · h/10</option><option value="A">АСА А · h/14</option><option value="sans">Arial</option>
    </select></label>
    <label>Высота, мм<select value={format.height??3.5} onChange={e=>change({...format,height:Number(e.target.value)})}>
      {letteringHeights.filter(n=>n<max).map(n=><option key={n} value={n}>{String(n).replace('.',',')}</option>)}
    </select></label>
    <label>Начертание<select value={format.upright?'straight':'slant'} onChange={e=>change({...format,upright:e.target.value==='straight'})}>
      <option value="slant">Наклон 75°</option><option value="straight">Прямой</option>
    </select></label>
    {align && <label>Выравнивание<select value={format.align??'middle'} onChange={e=>change({...format,align:e.target.value as Lettering['align']})}>
      <option value="start">Слева</option><option value="middle">По центру</option><option value="end">Справа</option>
    </select></label>}
    {rotation && <label>Поворот, °<input type="number" step="any" min="-360" max="360" value={format.rotation??0}
      onChange={e=>change({...format,rotation:Number(e.target.value)})}/></label>}
  </>;
}
