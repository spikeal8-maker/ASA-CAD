import {useState} from 'react';
import {recognize} from '../../../contracts/profileRecognition';
import type {PatternAction,ProfilePattern} from '../../../contracts/profilePattern';
import type {DraftController} from './useDraftCommands';
import type {CadApplication} from '../../../contracts/application';
import {fmt} from './geometry';
import './patterns.css';

export function PatternEditor({c,app,selected=false}:{c:DraftController;app:CadApplication;selected?:boolean}){
  const [message,set]=useState('');
  const [busy,lock]=useState(false);
  const [candidate,offer]=useState<ProfilePattern>();
  const sheet=c.sheet;
  if(!sheet)return null;
  const patterns=sheet.patterns??[];
  const items=patterns.filter(p=>!selected||p.rows.some(row=>c.selected&&row.includes(c.selected.id)));
  if(selected&&!items.length)return null;
  async function run(profile:PatternAction){
    if(busy)return;
    lock(true);set('');
    try{
      const result=await app.execute({id:'draft.batch',payload:{sheetId:sheet!.id,add:[],remove:[],profile}});
      if(!result.ok)set(result.error?.message??'Проверьте параметры массива');
      else offer(undefined);
    }finally{lock(false);}
  }
  function find(){
    const used=new Set(patterns.flatMap(p=>p.rows.flat()));
    const found=recognize(c.list.filter(e=>!used.has(e.id)));
    offer(found);set(found?'':'Не найдены одинаковые профили со скруглениями и равным шагом по X');
  }
  return <div className="kd-patterns">
    {items.map(p=>{
      const id=p.rows[0][0];
      return <details key={id} open={selected||undefined}>
        <summary>Массив · {p.rows.length} шт. · шаг {fmt(Math.abs(p.pitch))} мм</summary>
        <form key={p.height+'/'+p.pitch} onSubmit={e=>{
          e.preventDefault();
          const data=new FormData(e.currentTarget);
          const num=(k:string)=>Number(String(data.get(k)).replace(',','.'));
          void run({op:'resize',id,height:num('height'),pitch:Math.sign(p.pitch)*num('pitch')});
        }}>
          <small>Образец {p.pitch<0?'справа':'слева'}. Радиусы скруглений сохраняются.</small>
          <label>Высота образца, мм<input name="height" inputMode="decimal" required defaultValue={+p.height.toFixed(9)}/></label>
          <label>Шаг массива, мм<input name="pitch" inputMode="decimal" required defaultValue={+Math.abs(p.pitch).toFixed(9)}/></label>
          <button type="submit" disabled={busy}>Перестроить</button>
          <button type="button" disabled={busy} onClick={()=>void run({op:'detach',id})}>Разорвать связь</button>
        </form>
      </details>;
    })}
    {!selected&&<button type="button" disabled={busy} onClick={find}>Найти массив профилей</button>}
    {candidate&&<div>
      Профилей {candidate.rows.length} · высота {fmt(candidate.height)} мм · шаг {fmt(Math.abs(candidate.pitch))} мм
      <button disabled={busy} onClick={()=>void run({op:'bind',pattern:candidate})}>Связать профили</button>
      <button onClick={()=>offer(undefined)}>Отмена</button>
    </div>}
    {message&&<div role="alert">{message}</div>}
  </div>;
}