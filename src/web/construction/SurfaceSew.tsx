import {useEffect,useMemo,useState} from 'react';
import {construct,type Construction,type ConstructionChange} from '../../contracts/construction';
import {shellMembers,shellTopology} from '../../contracts/construction/seam';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {ConstructionHeader} from './ConstructionHeader';
import type {ConstructionProps} from './ConstructionPanel';

type Props=ConstructionProps&{items:Construction[];back():void;title:string};
function choices(items:Construction[],join:boolean){
  const used=new Set<string>();
  return items.flatMap((s,i)=>{
    if(join&&used.has(s.id))return [];
    const group=shellMembers(items,s);
    for(const a of group)used.add(a.id);
    const label=(i+1)+'. '+s.name+(group.length>1?' · оболочка ('+group.length+')':'');
    return [{id:s.id,label,group}];
  });
}
function prepare(members:Construction[],join:boolean,peel:boolean){
  if(members.length<2)throw Error('Выберите две или более поверхности');
  const [a,b,...rest]=members;
  const topology=shellTopology(members),geometry=construct(a.tool,a.values);
  geometry.surface!.seams=topology.joins.map(j=>j.points);
  if(!join&&peel&&members.length>2)shellTopology(members.slice(1));
  const payload:ConstructionChange={op:'sewSurface',id:a.id,other:b.id,join,
    ...join?{extra:rest.map(s=>s.id)}:{peel}};
  return {a,topology,geometry,payload,members};
}

export function SurfaceSew({items,title,app,part,tool,close,back,show}:Props){
  const join=tool==='stitch';
  const options=useMemo(()=>choices(items,join),[part.constructions,join]);
  const [ids,select]=useState(()=>options.slice(0,join?2:1).map(s=>s.id));
  const [single,peel]=useState(false);
  const [busy,lock]=useState(false),[error,warn]=useState('');
  const draft=useMemo<Partial<ReturnType<typeof prepare>>&{error?:string}>(()=>{
    try{return prepare(options.filter(o=>ids.includes(o.id)).flatMap(o=>o.group),join,single);}
    catch(e){return {error:e instanceof Error?e.message:'Проверьте границы поверхностей'};}
  },[ids,single,join,options]);
  useEffect(()=>{
    show(draft.a&&draft.geometry?{geometry:draft.geometry,tool:draft.a.tool,id:draft.a.id}:null);
  },[draft,show]);
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();close();}
    }
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[busy,close]);
  const {members,topology,payload}=draft;
  const commit=async()=>{
    if(!members||!payload||busy)return;
    warn('');lock(true);
    try{
      if(!members.every(s=>part.constructions?.includes(s)))throw Error('Состав поверхностей изменился');
      if(await commitPartEdit(app,part,{id:'feature.construction',payload}))close();
    }catch(e){warn(e instanceof Error?e.message:'Ядро не смогло сшить поверхности');}
    finally{lock(false);}
  };
  return <form className="cad-construction" role="dialog" aria-label={title} onKeyDown={e=>e.stopPropagation()}
    onSubmit={e=>{e.preventDefault();void commit();}} onChange={()=>warn('')}>
    <ConstructionHeader title={title} busy={busy} close={close}/>
    <div className="construct-fields">
      <button type="button" disabled={busy} onClick={back}>К плоским границам</button>
      {join?<><div className="construct-actions">
        <button type="button" disabled={busy} onClick={()=>{warn('');select(options.map(s=>s.id));}}>Выбрать все</button>
        <button type="button" disabled={busy} onClick={()=>{warn('');select([]);}}>Снять выбор</button>
      </div>
      <div className="shell-choices">{options.map(o=><label key={o.id}>
        <input type="checkbox" checked={ids.includes(o.id)} disabled={busy}
          onChange={e=>select(e.target.checked?[...ids,o.id]:ids.filter(s=>s!==o.id))}/>
        {o.label}</label>)}</div></>:<>
        <label>Грань оболочки<select disabled={busy} value={ids[0]} onChange={e=>{
          select([options.find(s=>s.id===e.target.value)!.id]);peel(false);
        }}>{options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
        {(options.find(o=>o.id===ids[0])?.group.length??0)>2&&<div className="shell-choices">
          <label><input type="checkbox" disabled={busy} checked={single} onChange={e=>peel(e.target.checked)}/>
            Отделить только выбранную грань</label>
        </div>}
      </>}
      {topology&&members&&<small data-surface-seam={topology.gap} data-free-edges={topology.free}>
        {topology.closed?'Замкнутая':'Открытая'} оболочка · граней {members.length},
        общих кромок {topology.joins.length}, свободных {topology.free}.
        {' '}Зазор по контрольным точкам до {+topology.gap.toPrecision(3)} мм.</small>}
      <small>{join?'Кромки должны совпадать по всей длине. Для экспорта выберите грань в сохранённых построениях.':
        'Параметры граней и связанные кривые сохранятся.'}</small>
    </div>
    {(error||draft.error)&&<div role="alert">{error||draft.error}</div>}
    <footer><button type="button" disabled={busy} onClick={close}>Отмена</button>
      <button type="submit" disabled={busy||!payload}>{join?'Сшить':'Расшить'}</button></footer>
  </form>;
}
