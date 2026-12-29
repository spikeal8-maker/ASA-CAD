import {useEffect,useMemo,useState} from 'react';
import {construct,type Construction,type ConstructionChange} from '../../contracts/construction';
import {editedValues,history,normal,type Axis,type SurfaceEdit} from '../../contracts/construction/surfaceHistory';
import {readSurface} from '../../contracts/construction/parametric';
import {add,scale,Values} from '../../contracts/construction/geometry';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {ConstructionHeader} from './ConstructionHeader';
import type {ConstructionProps} from './ConstructionPanel';

function prepare(tool:string,s:Construction,axis:Axis,end:boolean,raw:string){
  const ops=history(s.values);
  let stop=-1;
  for(let i=0;i<ops.length;i++)if(ops[i].kind==='cutSheet')stop=i;
  let edit:SurfaceEdit;
  if(tool==='untrim'){
    if(stop<0)throw Error('Выберите поверхность, усечённую по U или V');
    ops.splice(stop,1);
  }else if(tool==='reverse')ops.push({kind:'reverse'});
  else{
    const n=new Values([raw]).n(0);
    if(tool==='parallelSheet')edit={kind:tool,amount:n};
    else edit={kind:tool==='extended'?'extended':'cutSheet',axis,end:tool==='splitSheet'?false:end,amount:n/100};
    ops.push(edit);
  }
  const values=editedValues(s.values,ops);
  const geometry=construct(s.tool,values);
  let vector='';
  if(tool==='reverse'||tool==='parallelSheet'){
    const {surface}=readSurface(s.tool,values);
    for(const t of [.5,.375,.625])try{
      const direction=normal(surface,t,t),p=surface.at(t,t);
      const tip=add(p,scale(direction,.28*Math.sqrt(geometry.surface!.area)));
      vector=direction.map(d=>+d.toFixed(5)).join('  ');
      geometry.tips=[[p,tip]];geometry.labels=[[tip,'N']];
      break;
    }catch{/* A singular point cannot represent the orientation. */}
  }
  const command:ConstructionChange=tool==='splitSheet'?
    {op:'splitSurface',id:s.id,axis,parameter:new Values([raw]).n(0)/100}:
    {op:'edit',item:{...s,values}};
  return {geometry,command,vector};
}
type Props=ConstructionProps&{items:Construction[];back():void;title:string};
export function SurfaceOperation({items,title,app,part,tool,close,back,show}:Props){
  const [id,select]=useState(items[0].id);
  const [axis,direction]=useState<Axis>('u'),[end,side]=useState(false);
  const [raw,input]=useState(tool==='parallelSheet'?'2':tool==='extended'?'20':'50');
  const [busy,lock]=useState(false),[error,warn]=useState('');
  const current=items.find(s=>s.id===id);
  const draft=useMemo<Partial<ReturnType<typeof prepare>>&{error?:string}>(()=>{
    try{
      if(!current)throw Error('Исходная поверхность недоступна');
      return prepare(tool,current,axis,end,raw);
    }catch(e){return {error:e instanceof Error?e.message:'Проверьте параметры'};}
  },[tool,current,axis,end,raw]);
  useEffect(()=>{
    show(current&&draft.geometry?{geometry:draft.geometry,tool:current.tool,id:current.id}:null);
  },[draft,current,show]);
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();close();}
    }
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[busy,close]);
  const param=['extended','cutSheet','splitSheet'].includes(tool);
  const label=tool==='parallelSheet'?'Смещение по нормали, мм':tool==='extended'?'Продление по параметру, %':'Граница, %';
  const commit=async()=>{
    if(!draft.command||busy)return;
    warn('');lock(true);
    try{
      if(await commitPartEdit(app,part,{id:'feature.construction',payload:draft.command}))close();
    }catch(e){warn(e instanceof Error?e.message:'Не удалось обработать поверхность');}
    finally{lock(false);}
  };
  return <form className="cad-construction" role="dialog" aria-label={title} onKeyDown={e=>e.stopPropagation()}
    onSubmit={e=>{e.preventDefault();void commit();}} onChange={()=>warn('')}>
    <ConstructionHeader title={title} busy={busy} close={close}/>
    <div className="construct-fields">
      <button type="button" disabled={busy} onClick={back}>К плоской границе</button>
      <label htmlFor="edit-surface">Поверхность</label>
      <select value={id} id="edit-surface" onChange={e=>select(items.find(a=>a.id===e.target.value)!.id)}>
        {items.map((s,i)=><option key={s.id} value={s.id}>{i+1}. {s.name}</option>)}
      </select>
      {param&&<>
        <label htmlFor="edit-axis">Направление</label>
        <select id="edit-axis" value={axis} onChange={e=>direction(e.target.value as Axis)}>
          <option value="u">U · вдоль сечения</option><option value="v">V · поперёк</option>
        </select>
      </>}
      {(param||tool==='parallelSheet')&&<>
        <label htmlFor="edit-amount">{label}</label>
        <input id="edit-amount" inputMode="decimal" value={raw} onChange={e=>input(e.target.value)}/>
      </>}
      {param&&tool!=='splitSheet'&&<>
        <label htmlFor="edit-side">{tool==='extended'?'Продлить':'Сохранить'}</label>
        <select id="edit-side" value={+end} onChange={e=>side(e.target.value==='1')}>
          <option value="0">Начало</option><option value="1">Конец</option>
        </select>
      </>}
      {tool==='splitSheet'&&<small>Показана первая часть. Обе части сохранятся независимо. Связанные кривые останутся у первой части.</small>}
      {tool==='extended'&&<small>Продление по касательной к граничной изокривой с сохранением направления.</small>}
      {tool==='reverse'&&<small>Изменится направление обхода U и нормали.</small>}
      {draft.vector&&<small data-normal={draft.vector}>Новая нормаль N (X, Y, Z) · {draft.vector}</small>}
      {tool==='untrim'&&<small>Снимается последняя обрезка. Исходные сечения сохраняются.</small>}
      {draft.geometry?.surface&&<small>Площадь сетки ≈ {+draft.geometry.surface.area.toFixed(3)} мм²</small>}
    </div>
    {(error||draft.error)&&<div role="alert">{error||draft.error}</div>}
    <footer><button type="button" disabled={busy} onClick={close}>Отмена</button>
      <button type="submit" disabled={busy||!draft.command}>Применить</button></footer>
  </form>;
}
