import { useEditForm } from './useEditForm';
import { sheetFormats, type SheetSettings } from '../../../contracts/drafting';
import type { CadApplication } from '../../../contracts/application';
import { scaleText } from './SheetFrame';
import type { DraftController } from './useDraftCommands';

const names={ name:'Наименование', designation:'Обозначение', material:'Материал',
  author:'Разработал', checked:'Проверил', group:'Организация / класс' };
export function SheetForm({app,c}:{app:CadApplication;c:DraftController}) {
  const s=c.sheet!;
  const binding=useEditForm(c,true,async element=>{
    const form=new FormData(element);
    const settings:SheetSettings={format:form.get('format') as SheetSettings['format'],orientation:form.get('orientation') as SheetSettings['orientation'],
      scale:Number(form.get('scale')), stamp:{...s.stamp}};
    for(const k of Object.keys(names) as (keyof typeof names)[]) settings.stamp[k]=String(form.get(k)??'');
    const r=await app.execute({id:'drawing.sheet',payload:{op:'edit',sheetId:s.id,settings}});
    if(r.ok)c.start(); else c.warn(r.error?.message ?? 'Ошибка изменения листа');
    return r.ok;
  });
  return <form {...binding} className="kd-form">
    <label>Формат<select name="format" defaultValue={s.format}>{Object.keys(sheetFormats).map(f=><option key={f}>{f}</option>)}</select></label>
    <label>Ориентация<select name="orientation" defaultValue={s.orientation}>
      <option value="landscape">Альбомная</option><option value="portrait">Книжная</option>
    </select></label>
    <label>Масштаб<select name="scale" defaultValue={s.scale}>{Array.from(new Set([.01,.02,.05,.1,.2,.4,.5,1,2,2.5,5,10,20,s.scale])).sort((a,b)=>a-b)
      .map(x=><option key={x} value={x}>{scaleText(x)}</option>)}</select></label>
    <div className="kd-subtitle">Основная надпись</div>
    {(Object.keys(names) as (keyof typeof names)[]).map(k=><label key={k} className="kd-stack">
      {names[k]}<input name={k} maxLength={120} defaultValue={s.stamp[k]}/></label>)}
    <div className="kd-switch"><button type="submit" className="kd-primary">Применить</button>
      <button type="button" onClick={()=>c.start()}>Отмена</button></div>
  </form>;
}
