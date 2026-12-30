import React,{useState} from 'react';
import {objectsOf} from '../../contracts/objects';
import type {CadPartDocument} from '../../contracts/document';
import {bendTypes,flatTypes} from '../../contracts/construction/metal';
import {xyz} from '../../contracts/construction/geometry';
import {constructionTools} from '../../contracts/construction';
import {plainSheet} from '../../contracts/construction/metalJoints';
import {JoinSheets} from './JoinSheets';

export function RecipeSelector({tool,part,onChange,update}:{update(i:number,v:string):void;tool:string;part:CadPartDocument;onChange(id:string,values:string[],name:string,partner?:string):void}){
  const [id,select]=useState('');
  const def=constructionTools[tool],blank=()=>def.fields.map(f=>f[2]);
  if(tool==='joinBend')return <JoinSheets part={part} onChange={onChange}/>;
  const stock=(objectsOf(part)??[]).filter(o=>{
    if(!o.shape||o.locked||o.hidden||o.shape.cut)return false;
    const source=o.construction?.tool;
    if(source===tool)return true;
    if(tool==='sheetCorner')return plainSheet(o);
    if(flatTypes.includes(tool))return !!source&&bendTypes.includes(source);
    if(bendTypes.includes(tool)&&(source==='sheet'||source==='unbend'))return true;
    return (tool==='sheet'||bendTypes.includes(tool))&&o.shape.kind==='box'&&
      !o.shape.angle&&!o.shape.basis&&!o.shape.radius;
  });
  const selected=stock.find(o=>o.id===id);
  const replace=!!selected&&(tool!=='flatSheet'||selected.construction?.tool===tool);
  return <>
    {tool==='sheetCorner'&&<small>Две перпендикулярные стенки на основании XY. Нахлёст задаёт вылет стенки X над торцом Y, до толщины листа.</small>}
    {['board','deriveBoard'].includes(tool)&&<small>Механический контур платы без электроники и трассировки.</small>}
    {tool==='form'&&<small>Форма по трём контурам с подразделением рёбер. Меняйте координаты вершин сетки.</small>}
    {tool==='autoBridge'&&<div>Соединитель по двум точкам. Выберите вариант сечения.
      {[.45,.75,1].map((k,i)=><button type="button" key={k} onClick={()=>update(4,String(k))}>{['Лёгкий','Средний','Полный'][i]}</button>)}
    </div>}
    {stock.length>0&&<div>
      <label htmlFor="construction-stock">Исходная операция</label>
      <select value={id} id="construction-stock" onChange={e=>{
        select(e.target.value);
        const item=stock.find(o=>o.id===e.target.value);
        const s=item?.shape,base=blank();
        if(!s||!item)return onChange('',base,def.title);
        const recipe=item.construction;
        if(recipe&&(recipe.values.length===base.length||tool==='loft'&&recipe.tool===tool)){
          const copy=tool==='flatSheet'&&recipe.tool!==tool;
          const values=[...recipe.values];
          if(tool==='hem')values[6]='180';
          return onChange(copy?'':item.id,values,copy?def.title:item.name);
        }
        const start=xyz([s.x-s.width/2,s.y-s.length/2,item.z]);
        if(tool==='sheetCorner')return onChange(item.id,[start,String(s.width),String(s.length),String(s.height),
          base[4],base[5],base[6],String(s.height)],item.name);
        if(tool==='sheet')return onChange(item.id,[start,String(s.width),String(s.length),String(s.height)],item.name);
        base[0]=start;base[1]=String(s.length);base[2]=String(s.height);
        const allowance=(Number(base[3])+s.height*Number(base[7]))*Number(base[6])*Math.PI/180;
        base[4]=base[5]=String((s.width-allowance)/2);
        onChange(item.id,base,item.name);
      }}>
        <option value="">＋ Новое тело</option>
        {stock.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      {replace&&<small>Тело будет перестроено из исходных параметров. Последующие перемещения и правки сетки сбросятся.</small>}
    </div>}
    {(bendTypes.includes(tool)||flatTypes.includes(tool))&&<small>
      Один прямой сгиб. Длина развёртки равна сумме полок и припуска по нейтральному слою.
      {tool==='flatSheet'&&' Создайте копию со смещением, чтобы разделить тела.'}
    </small>}
  </>;
}
