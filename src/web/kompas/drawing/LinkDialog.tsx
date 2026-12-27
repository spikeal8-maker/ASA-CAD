import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LabPartChoice } from '../../../host/LabAssemblyParts';
import type { ViewLayout } from '../../../contracts/partProjection';

export function LinkDialog({rows,close,submit,busy,error}:{rows:LabPartChoice[];close():void;busy:boolean;
  submit(id:string,layout:ViewLayout):void;error:string}){
  const [id,pick]=useState(''),[layout,choose]=useState<ViewLayout>('standard');
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(<dialog className="part-sheet" ref={ref} aria-label="Связать с моделью"
    onCancel={e=>{e.preventDefault();if(!busy)close();}} onKeyDown={e=>e.stopPropagation()}>
    <form onSubmit={e=>{e.preventDefault();if(!busy&&id)submit(id,layout);}}>
      <header>Связать с моделью<button disabled={busy} type="button" aria-label="Закрыть" onClick={close}>×</button></header>
      <fieldset disabled={busy}>
        <label>Исходная деталь<select required value={id} onChange={e=>pick(e.target.value)}>
          <option value="">{rows.length?'Выберите модель':'Нет сохранённых деталей'}</option>
          {rows.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}
        </select></label>
        <label>Виды на листе<select value={layout} onChange={e=>choose(e.target.value as ViewLayout)}>
          <option value="standard">Три стандартных вида</option><option value="front">Спереди</option>
          <option value="top">Сверху</option><option value="left">Слева</option><option value="iso">Изометрия</option>
        </select></label>
        <p>На пустом листе появятся виды модели. На готовом листе обновятся только совпадающие проекции. Размеры и надписи сохранятся.</p>
        {error&&<p role="alert">{error}</p>}
        <footer><button type="button" onClick={close}>Отмена</button>
          <button type="submit" disabled={!id}>{busy?'Проверка…':'Связать виды'}</button></footer>
      </fieldset>
    </form>
  </dialog>,document.body);
}
