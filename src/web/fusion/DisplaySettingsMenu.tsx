import React,{useSyncExternalStore} from 'react';
import {getFusionDisplay,setFusionDisplay,subscribeFusionDisplay} from './fusionDisplay';
import {LiveNavIcon} from './LiveNavIcon';

/**
 * Fusion 360 parity for the Navigation Bar: Display Settings and Grid and
 * Snaps live at the bottom of the canvas. Presentation-only; the WebGL grid
 * reads the same store.
 */
export function DisplaySettingsMenu(){
 const display=useSyncExternalStore(subscribeFusionDisplay,getFusionDisplay,getFusionDisplay);
 const [open,setOpen]=React.useState<'display'|'grid'|null>(null);
 const close=()=>setOpen(null);
 const toggle=(key:'display'|'grid')=>setOpen(open===key?null:key);
 return <>
  <button type="button" aria-label="Отображение" title="Отображение" aria-haspopup="dialog" aria-expanded={open==='display'} onClick={()=>toggle('display')}><LiveNavIcon id="display"/></button>
  {open==='display'&&<div className="live-nav-menu" role="dialog" aria-label="Отображение">
   <strong>Отображение</strong>
   <label><input type="checkbox" aria-label="Сетка" checked={display.gridVisible} onChange={e=>setFusionDisplay({gridVisible:e.target.checked})}/>Сетка</label>
   <p className="live-nav-note">Плоскости начала координат подсвечиваются только при выборе плоскости для команды.</p>
   <button type="button" className="live-nav-close" aria-label="Закрыть отображение" onClick={close}>Закрыть</button>
  </div>}
  <button type="button" aria-label="Сетка и привязки" title="Сетка и привязки" aria-haspopup="dialog" aria-expanded={open==='grid'} onClick={()=>toggle('grid')}><LiveNavIcon id="grid"/></button>
  {open==='grid'&&<div className="live-nav-menu" role="dialog" aria-label="Сетка и привязки">
   <strong>Сетка и привязки</strong>
   <label><input type="checkbox" aria-label="Показать сетку" checked={display.gridVisible} onChange={e=>setFusionDisplay({gridVisible:e.target.checked})}/>Показать сетку</label>
   <label><input type="radio" name="grid-mode" aria-label="Адаптивная сетка" checked={display.gridMode==='adaptive'} onChange={()=>setFusionDisplay({gridMode:'adaptive'})}/>Адаптивный шаг</label>
   <label><input type="radio" name="grid-mode" aria-label="Фиксированная сетка" checked={display.gridMode==='fixed'} onChange={()=>setFusionDisplay({gridMode:'fixed'})}/>Фиксированный шаг</label>
   <label>Основной шаг, мм<input type="number" min="1" step="any" aria-label="Основной шаг сетки" value={display.gridMajor} disabled={display.gridMode!=='fixed'} onChange={e=>{const v=Number(e.target.value);if(Number.isFinite(v)&&v>=1)setFusionDisplay({gridMajor:v});}}/></label>
   <label>Малых делений<input type="number" min="1" max="20" step="1" aria-label="Малых делений сетки" value={display.gridSubdivisions} disabled={display.gridMode!=='fixed'} onChange={e=>{const v=Math.round(Number(e.target.value));if(Number.isInteger(v)&&v>=1&&v<=20)setFusionDisplay({gridSubdivisions:v});}}/></label>
   <button type="button" className="live-nav-close" aria-label="Закрыть настройки сетки" onClick={close}>Закрыть</button>
  </div>}
 </>;
}
