import {useState} from 'react';
import {objectsOf} from '../../contracts/objects';
import type {CadPartDocument} from '../../contracts/document';
import {constructionTools} from '../../contracts/construction';
import {plainSheet,jointFields} from '../../contracts/construction/metalJoints';

export function JoinSheets({part,onChange}:{part:CadPartDocument;onChange(id:string,values:string[],name:string,partner?:string):void}){
  const [selected,select]=useState(''),[partner,pair]=useState('');
  const tool=constructionTools.joinBend;
  const items=objectsOf(part)??[];
  const sheets=items.filter(plainSheet);
  const first=sheets.find(o=>o.id===selected);
  const blank=()=>tool.fields.map(f=>f[2]);
  const joints=items.filter(o=>o.construction?.tool==='joinBend'&&o.shape&&!o.hidden&&!o.locked&&!o.shape.cut);
  return <>
    <small>Задайте полки по размерам или выберите горизонтальный лист XY и вертикальный YZ справа (+X).
      У листов должны совпадать ширина по Y и толщина.</small>
    {(sheets.length>0||joints.length>0)&&<div>
      <label htmlFor="construction-stock">Первая полка или готовый сгиб</label>
      <select id="construction-stock" value={selected} onChange={e=>{
        const id=e.target.value;
        select(id);pair('');
        const joint=joints.find(o=>o.id===id);
        if(joint)return onChange(id,[...joint.construction!.values],joint.name);
        onChange(id,blank(),tool.title,id);
      }}>
        <option value="">＋ По размерам полок</option>
        {[...sheets,...joints].map((o,i)=><option value={o.id} key={o.id}>{i+1}. {o.name}</option>)}
      </select>
    </div>}
    {first&&<div>
      <label htmlFor="construction-partner">Вторая полка YZ</label>
      <select id="construction-partner" value={partner} onChange={e=>{
        const id=e.target.value;
        pair(id);
        const second=sheets.find(o=>o.id===id);
        let values=blank();
        // Keep invalid pairs selected so the panel can display the exact
        // dimensional conflict and leave the model untouched.
        if(second)try{values=jointFields(first,second);}catch{/* validated in preview */}
        onChange(first.id,values,tool.title,id||first.id);
      }}>
        <option value="">Укажите лист</option>
        {sheets.map((o,i)=>o!==first&&<option key={o.id} value={o.id}>{i+1}. {o.name}</option>)}
      </select>
      <small>Торцы подрезаются или удлиняются до касательных сгиба 90°. Внешние размеры сохраняются.
        Исходные листы можно вернуть через «Исключить» → «Восстановить исключённые тела».</small>
    </div>}
    {joints.some(o=>o.id===selected)&&<small>Тело перестроится по параметрам сгиба. Правки сетки и смещения сбросятся.</small>}
  </>;
}
