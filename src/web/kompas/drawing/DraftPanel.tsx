import { isEdit } from './operations';
import { OperationPanel } from './OperationPanel';
import { DistancePanel } from './DimensionOptions';
import { useState } from 'react';
import { run, DocIcon, Tool, type Actions } from '../DocumentBar';
import type { CadApplication } from '../../../contracts/application';
import { GeometryForm } from './GeometryForm';
import { LayerPanel } from './LayerPanel';
import { SheetForm } from './SheetForm';
import { scaleText } from './SheetFrame';
import { toolIds } from './geometry';
import type { DraftController } from './useDraftCommands';
import type { DraftGeometry } from '../../../contracts/drafting';

export function DraftPanel({c,actions,app,active}:{c:DraftController;actions:Actions;app:CadApplication;active:string}) {
  const [filter,search]=useState('');
  const label=(e:DraftGeometry)=>actions.get(toolIds[e.type])!.label;
  const g=c.type ? c.geometry(c.points) : c.mode==='select' ? c.selected : null;
  const sheet=c.sheet;
  const items = c.list.map((e,i)=>({e,name:label(e)+' '+(i+1)+(e.text?' · '+e.text:'')}))
    .filter(x=>x.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return <aside className="kd-panel">
    <div className="kd-switch kd-panel-tabs">
      <button aria-pressed={c.panel==='tree'} onClick={()=>c.showPanel('tree')}>{sheet?'Дерево чертежа':'Дерево фрагмента'}</button>
      <button aria-pressed={c.panel==='props'} onClick={()=>c.showPanel('props')}>Параметры</button>
    </div>
    <div className="kd-scroll">
      {c.panel==='tree' ? <>
        <div className="kd-tools-row">
          {['draft.select','view.fit','drawing.layer','drawing.sheet','drawing.stamp','draft.newSheet','draft.distance'].map(id=>
            actions.has(id)&&<Tool key={id} action={actions.get(id)!} size={17}/>)}
        </div>
        <div className="kd-tree-head">
          <button onClick={()=>sheet?c.start('sheet'):run(actions,'view.fit')}>0　Системный вид ▾</button>
          <button onClick={()=>c.start('layers')}>0　{c.layer==='Основной'?'Системный слой':c.layer} ▾</button>
        </div>
        <input type="search" aria-label="Найти объект" placeholder="Поиск по дереву" value={filter} onChange={e=>search(e.target.value)}/>
        {sheet && <button className="kd-tree-row" onClick={()=>c.start('sheet')}>
          <DocIcon id="drawing.sheet" size={16}/>Листы · {sheet.name}<strong>{sheet.format} · {sheet.orientation==='landscape'?'Альбомная':'Книжная'}</strong>
        </button>}
        <div className="kd-tree-row"><DocIcon id="draft.tree" size={16}/>Системный вид ({scaleText(sheet?.scale??1)})<strong>Объекты · {c.list.length}</strong></div>
        <div className="kd-tree">
          {items.map(({e,name})=><button key={e.id} aria-pressed={e.id===c.selected?.id} title={name}
            onClick={()=>{ if (isEdit(c.mode)||c.radial && !c.selected || c.mode==='hatch' || c.mode==='centerMark' || c.mode==='offset') c.pick(e.points[0],e);
              else c.start('select',e); }}>
            <DocIcon id={toolIds[e.type]} size={17}/><span>{name}</span></button>)}
        </div>

      </> : <>
        <div className="kd-subtitle">{g?label(g):actions.get(active)?.label}</div>
        <p className="kd-tip">{c.selected && c.mode==='select' ? 'Измените параметры или перетащите объект на поле.' : c.hint}</p>
        {c.error && <p className="kd-alert" role="alert">{c.error}</p>}
        {isEdit(c.mode)?<OperationPanel key={c.mode} c={c} op={c.mode}/>:c.mode==='distance'? <DistancePanel c={c}/> : c.mode==='layers' ? <LayerPanel app={app} c={c}/> : c.mode==='sheet' && sheet ? <SheetForm key={JSON.stringify([sheet.id,sheet.stamp,sheet.scale,sheet.orientation,sheet.format])} app={app} c={c}/>
          : g && (!c.radial || c.selected) ? <GeometryForm key={c.type?c.type+JSON.stringify(c.points):JSON.stringify(c.selected)}
            c={c} g={g} edit={!c.type}/>
          : c.mode==='offset' ? <div className="kd-form"><label>Расстояние<input type="number" step="any" min={0} value={c.gap} onChange={e=>c.setGap(Number(e.target.value))}/></label></div>
          : null}
        {c.selected && c.mode==='select' && <div className="kd-switch kd-edit">
          <Tool action={actions.get('draft.copy')!} label="Копировать"/>
          <Tool action={actions.get('draft.delete')!} label="Удалить"/>
        </div>}
      </>}
    </div>
    <div className="kd-help">Esc · Завершить команду<br/>Колесо · Масштаб и сдвиг<br/>Shift · Орто　Alt · Без привязок</div>
  </aside>;
}
