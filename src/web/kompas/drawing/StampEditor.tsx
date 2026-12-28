import type { WorkspaceProps } from '../WorkspaceProps';
import { useLayoutEffect, useRef, useState } from 'react';
import type { CadApplication } from '../../../contracts/application';
import type { CadDrawingSheet } from '../../../contracts/document';
import { additionalCells, stampCells, updateCell } from './stampCells';
import { CellInk } from './SheetFrame';
import { LetteringForm } from './LetteringForm';
import './stamp.css';

export function StampEditor({app,sheet,initial,index,count,close,save,setPendingEdit}:{
  setPendingEdit:WorkspaceProps['setPendingEdit'];
  app:CadApplication;sheet:CadDrawingSheet;initial:string;index:number;count:number;close():void;save():void;
}) {
  const [stamp,set]=useState(sheet.stamp);
  const [key,select]=useState(initial);
  const [error,warn]=useState('');
  const dialog=useRef<HTMLDialogElement>(null), input=useRef<HTMLTextAreaElement>(null);
  const cells=stampCells({...sheet,stamp},index,count), side=additionalCells({...sheet,stamp});
  const editable=[...cells,...side].filter(c=>!c.fixed)
    .sort((a,b)=>a.y-b.y||a.x-b.x);
  const cell=editable.find(c=>c.key===key)??editable[0];
  const height=stamp.form==='2a'?15:55;
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useLayoutEffect(()=>{input.current?.focus();input.current?.select();},[cell.key]);
  function next(n:number) { select(editable[(editable.indexOf(cell)+n+editable.length)%editable.length].key); }
  useLayoutEffect(()=>{
    if(stamp===sheet.stamp)return;
    setPendingEdit({apply});
    return ()=>setPendingEdit(null);
  },[stamp,setPendingEdit]);
  async function apply() {
    const r=await app.execute({id:'drawing.sheet',payload:{op:'edit',sheetId:sheet.id,settings:{...sheet,stamp}}});
    if(!r.ok) {warn(r.error?.message??'Ошибка записи надписи');return false;}
    close();return true;
  }
  return <dialog ref={dialog} className="kd-stamp-dialog kd-title-block" aria-label="Основная надпись" onCancel={close}
    onKeyDown={e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();save();}}}>
    <header><strong>Основная надпись</strong><span>{sheet.name} · Форма {stamp.form==='2a'?'2а':'1'} · 185 × {height} мм</span>
      <button aria-label="Закрыть" onClick={close}>×</button></header>
    <div className="kd-stamp-fields">
      <div className="kd-stamp-preview">
        <svg viewBox={'-1 -1 187 '+(height+2)} role="group" aria-label="Графы основной надписи">
          {cells.map(c=><g key={c.key} data-field={c.fixed?undefined:c.key} onClick={()=>!c.fixed&&select(c.key)}>
            <rect x={c.x} y={c.y} width={c.w} height={c.h} stroke={cell.key===c.key?'#0875d1':'#303a43'}
              strokeWidth={cell.key===c.key?.55:.2} fill={c.fixed?'#f0f3f6':cell.key===c.key?'#c7e4ff':'white'}/>
            <CellInk cell={c}/><title>{c.label}</title>
          </g>)}
        </svg>
      </div>
      <div className="kd-extra-fields">{side.map(c=><button key={c.key} data-field={c.key} aria-pressed={c.key===cell.key}
        onClick={()=>select(c.key)}>{c.label}<strong>{c.value||'—'}</strong></button>)}</div>
      <section>
        <div>
          <div className="kd-stamp-move"><button aria-label="Предыдущая ячейка" onClick={()=>next(-1)}>‹</button>
            <strong>{cell.label}</strong><button aria-label="Следующая ячейка" onClick={()=>next(1)}>›</button></div>
          <textarea value={cell.value} aria-label="Текст ячейки" ref={input} rows={cell.h>10?3:1} maxLength={120}
            onKeyDown={e=>{if(e.key==='Tab'||(e.key==='Enter'&&(!e.shiftKey||cell.h<=10))){
              e.preventDefault();next(e.shiftKey?-1:1);}}}
            onChange={e=>set(updateCell(stamp,cell.key,cell.h<=10?e.target.value.replace(/\s*\n/g,' '):e.target.value))}/>
          <small>Tab и Shift+Tab · переход по графам{cell.h>10?'　 Shift+Enter · новая строка':''}</small>
        </div>
        <div className="kd-form"><LetteringForm format={{height:cell.size,...cell.format}} max={cell.h}
          change={format=>set({...stamp,lettering:{...stamp.lettering,[cell.key]:format}})}/></div>
      </section>
      {error && <p role="alert">{error}</p>}
    </div>
    <footer><span>Масштаб и номера листов заполняются автоматически</span>
      <button onClick={close}>Отмена</button><button className="kd-accept" onClick={()=>void apply()}>Применить</button></footer>
  </dialog>;
}
