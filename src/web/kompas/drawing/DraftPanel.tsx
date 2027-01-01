import {PatternEditor} from './PatternEditor';
import { isEdit } from './operations';
import { OperationPanel } from './OperationPanel';
import { DistancePanel } from './DimensionOptions';
import { useState } from 'react';
import { run, DocIcon, Tool, type Actions } from '../DocumentBar';
import type { CadApplication } from '../../../contracts/application';
import { GeometryForm,lineStyle } from './GeometryForm';
import { LayerPanel } from './LayerPanel';
import { SheetForm } from './SheetForm';
import { scaleText } from './SheetFrame';
import { toolIds } from './geometry';
import type { DraftController } from './useDraftCommands';
import type { DraftGeometry } from '../../../contracts/drafting';

export function DraftPanel({c,actions,app,active,tree,openRules}:{openRules:()=>void;tree:()=>void;c:DraftController;actions:Actions;app:CadApplication;active:string}) {
  const [expanded,expand]=useState(true);
  const [pages,togglePages]=useState(false);
  const [filter,search]=useState('');
  const label=(e:DraftGeometry)=>actions.get(toolIds[e.type])!.label;
  const g=c.type ? c.geometry(c.points) : c.mode==='select' ? c.selected : null;
  const sheet=c.sheet;
  const grouped=new Set(c.list.filter(e=>e.sectionView).map(e=>e.sectionKey));
  const items = c.list.map((e,i)=>({e,name:e.sectionView?'Сечение '+e.sectionView.layout.letter+'–'+e.sectionView.layout.letter:label(e)+' '+(i+1)+(e.text?' · '+e.text:'')}))
    .filter(({e})=>!e.sectionKey||e.sectionView||!grouped.has(e.sectionKey))
    .filter(x=>x.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return <aside className="kd-panel">
    <div className="kd-switch kd-panel-tabs">
      <button aria-pressed={c.panel==='tree'} onClick={tree}>{sheet?'Дерево чертежа':'Дерево фрагмента'}</button>
      <button aria-pressed={c.panel==='props'} onClick={()=>c.showPanel('props')}>Параметры</button>
    </div>
    <div className="kd-scroll">
      {c.panel==='tree' ? <>
        <div className="kd-tools-row">
          {['draft.select','view.fit','drawing.layer','drawing.sheet','drawing.stamp','draft.newSheet','draft.distance'].map(id=>
            actions.has(id)&&<Tool key={id} action={actions.get(id)!} size={17}/>)}
        </div>
        <div className="kd-tree-head">
          <button onClick={()=>sheet?c.start('sheet'):run(actions,'view.fit')}><b>0</b>Системный вид ▾</button>
          <button onClick={()=>c.start('layers')}><b>{Math.max(0,c.layers.findIndex(l=>l.name===c.layer)+1)}</b>{c.layer==='Основной'?'Системный слой':c.layer} ▾</button>
        </div>
        <input type="search" aria-label="Найти объект" placeholder="Поиск по дереву" value={filter} onChange={e=>search(e.target.value)}/>
        {sheet && <>
          <div className="kd-tree-row"><DocIcon id="drawing.sheet" size={17}/>Чертеж<strong>{sheet.format} · {sheet.orientation==='landscape'?'Альбомная':'Книжная'}</strong></div>
          <button className="kd-tree-row" aria-expanded={pages} onClick={()=>togglePages(!pages)}>
            {pages?'▾':'▸'} <DocIcon id="draft.import" size={16}/>Листы<strong>{sheet.name} / {c.sheets.length}</strong>
          </button>
          {pages&&c.sheets.map(page=><button key={page.id} className="kd-tree-row kd-page" aria-pressed={page.id===sheet.id}
            onClick={()=>c.changeSheet(page.id)} onDoubleClick={()=>c.start('sheet')}>{page.name}<strong>{page.format} · {scaleText(page.scale)}</strong></button>)}
        </>}
        <button className="kd-tree-row" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'▾':'▸'} <DocIcon id="draft.tree" size={16}/>Системный вид ({scaleText(sheet?.scale??1)})<strong>Объекты · {c.list.length}</strong></button>
        <button className="kd-tree-row" onClick={openRules}>ƒx　Ограничения и история</button>
        <PatternEditor key={sheet?.id} c={c} app={app}/>
        <div className="kd-tree" hidden={!expanded&&!filter}>
          {items.map(({e,name})=><button key={e.id} aria-pressed={e.id===c.selected?.id} title={name}
            onClick={()=>{ if (c.targetStep||c.build&&c.baseHint&&!c.selected||isEdit(c.mode)||c.radial && !c.selected || c.mode==='hatch' || c.mode==='centerMark' || c.mode==='offset') c.pick(e.points[0],e);
              else c.start('select',e); }}>
            <DocIcon id={e.sectionView?'draft.section':toolIds[e.type]} size={17}/><span>{name}</span></button>)}
        </div>

      </> : <>
        <div className="kd-subtitle">{c.auto?'Автолиния · '+(c.arcStep?'Дуга':'Отрезок'):g?label(g):actions.get(active)?.label}</div>
        <p className="kd-tip">{c.selected?.sectionKey?'Сечение связано в группу. Измените его параметры или разделите на отдельные линии.':c.selected && c.mode==='select' ? 'Измените параметры или перетащите объект на поле.' : c.hint}</p>
        {c.error && <p className="kd-alert" role="alert">{c.error}</p>}
        {c.mode==='select'&&c.selected?.sectionKey&&<button className="kd-tree-row" onClick={()=>run(actions,'draft.section')}>Изменить сечение</button>}
        {c.mode==='select'&&c.selected&&c.features.some(f=>f.ids.includes(c.selected!.id))&&
          <button className="kd-tree-row" onClick={openRules}>ƒx　Изменить построение</button>}
        {c.mode==='select'&&c.selected&&<PatternEditor key={c.selected.id} c={c} app={app} selected/>}
        {c.extra?<div className="kd-form">
          {lineStyle(c.style,c.setStyle)}
          {c.extra==='arcSweep'&&<label>Угол раствора, °<input type="number" step="any" value={c.sweep} onChange={e=>c.setSweep(Number(e.target.value))}/></label>}
          {c.extra==='pointGap'&&<label>Расстояние, мм<input type="number" step="any" min=".001" value={c.gap} onChange={e=>c.setGap(Number(e.target.value))}/></label>}
          {['touchTwo','roundAll','bevelAll'].includes(c.extra)&&<label>{c.extra==='bevelAll'?'Катет, мм':'Радиус, мм'}<input type="number" step="any" min=".001" value={c.gap} onChange={e=>c.setGap(Number(e.target.value))}/></label>}
          {['copyPath','copyRings','dividePoints'].includes(c.extra)&&<label>Число позиций<input type="number" min="2" max="100" value={c.instances} onChange={e=>c.setInstances(Number(e.target.value))}/></label>}
          <button disabled={!c.points.length} onClick={c.backPoint}>На шаг назад</button>
          <button onClick={()=>c.start()}>Отмена</button>
        </div>:c.build||c.auto&&c.arcStep||c.mode==='traceImage'?<div className="kd-form">
          {(!c.build||!['guideX','guideY','normalMid','bisector','halfPoint'].includes(c.build))&&lineStyle(c.style,c.setStyle)}
          {c.points.map(([x,y],i)=><div key={i}>Точка {i+1}　 X {+x.toFixed(3)}　 Y {+y.toFixed(3)}</div>)}
          <small>Щёлкните на листе или задайте X и Y на панели над ним. Enter подтверждает координаты.</small>
          <div className="kd-switch">
            {c.mode!=='traceImage'&&<button disabled={!c.points.length} onClick={c.backPoint}>Шаг назад</button>}
            <button onClick={()=>c.start()}>{c.mode==='traceImage'?'Отмена':'Завершить'}</button>
          </div>
        </div>:isEdit(c.mode)?<OperationPanel key={c.mode} c={c} op={c.mode}/>:c.mode==='distance'? <DistancePanel c={c}/> : c.mode==='layers' ? <LayerPanel app={app} c={c}/> : c.mode==='sheet' && sheet ? <SheetForm key={JSON.stringify([sheet.id,sheet.stamp,sheet.scale,sheet.orientation,sheet.format])} app={app} c={c}/>
          : g && !g.sectionKey && (!c.radial || c.selected) ? <GeometryForm key={c.type?c.type+JSON.stringify(c.points):JSON.stringify(c.selected)}
            c={c} g={g} edit={!c.type}/>
          : c.mode==='offset' ? <div className="kd-form"><label>Расстояние<input type="number" step="any" min={0} value={c.gap} onChange={e=>c.setGap(Number(e.target.value))}/></label></div>
          : null}
        {c.selected && !c.selected.sectionKey && c.mode==='select' && <div className="kd-switch kd-edit">
          <Tool action={actions.get('draft.copy')!} label="Копировать"/>
          <Tool action={actions.get('draft.delete')!} label="Удалить"/>
        </div>}
      </>}
    </div>
    <div className="kd-help">Esc · Завершить команду<br/>Колесо · Масштаб и сдвиг<br/>Shift · Орто　Alt · Без привязок</div>
  </aside>;
}
