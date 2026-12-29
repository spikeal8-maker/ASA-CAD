import {useEffect,useMemo,useState} from 'react';
import {construct,type Construction} from '../../contracts/construction';
import {commonSeam} from '../../contracts/construction/seam';
import {commitPartEdit} from '../../application/CommitSourceObjects';
import {ConstructionHeader} from './ConstructionHeader';
import {surfaceBytes} from './SurfaceFields';
import type {ConstructionProps} from './ConstructionPanel';

type Props=ConstructionProps&{items:Construction[];back():void;title:string};
export function SurfaceSew({items,title,app,part,tool,close,back,show}:Props){
  const join=tool==='stitch';
  const [id,choose]=useState(items[0].id),[peer,pair]=useState(items[1].id);
  const a=items.find(s=>s.id===id),b=items.find(s=>s.id===(join?peer:a?.shellMate));
  const [busy,lock]=useState(false),[error,warn]=useState('');
  const draft=useMemo<{edge?:ReturnType<typeof commonSeam>;geometry?:ReturnType<typeof construct>;error?:string}>(()=>{
    try{
      if(!a||!b||a===b)throw Error('Выберите две разные грани');
      const edge=commonSeam(a,b),geometry=construct(a.tool,a.values);
      geometry.surface!.seam=edge.points;
      return {edge,geometry};
    }catch(e){return {error:e instanceof Error?e.message:'Проверьте границы поверхностей'};}
  },[a,b]);
  useEffect(()=>{
    show(a&&draft.geometry?{geometry:draft.geometry,tool:a.tool,id:a.id}:null);
  },[draft,a,show]);
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'&&!busy){e.preventDefault();e.stopPropagation();close();}
    }
    window.addEventListener('keydown',escape,true);
    return ()=>window.removeEventListener('keydown',escape,true);
  },[busy,close]);
  const commit=async()=>{
    if(!a||!b||!draft.edge||busy)return;
    warn('');lock(true);
    try{
      if(!part.constructions?.includes(a)||!part.constructions.includes(b))throw Error('Состав поверхностей изменился');
      // Verify that the exact faces, not just the visible meshes, form a shell.
      if(join)surfaceBytes(a.tool,a.values,b);
      const payload={op:'sewSurface' as const,id:a.id,other:b.id,join};
      if(await commitPartEdit(app,part,{id:'feature.construction',payload}))close();
    }catch(e){warn(e instanceof Error?e.message:'Ядро не смогло сшить поверхности');}
    finally{lock(false);}
  };
  const options=items.map((s,i)=><option key={s.id} value={s.id}>{i+1}. {s.name}</option>);
  return <form className="cad-construction" role="dialog" aria-label={title} onKeyDown={e=>e.stopPropagation()}
    onSubmit={e=>{e.preventDefault();void commit();}} onChange={()=>warn('')}>
    <ConstructionHeader title={title} busy={busy} close={close}/>
    <div className="construct-fields">
      <button type="button" disabled={busy} onClick={back}>К плоским границам</button>
      <label>Первая грань<select disabled={busy} value={id} onChange={e=>{
        if(e.target.value===peer)pair(id);
        choose(items.find(s=>s.id===e.target.value)!.id);
      }}>{options}</select></label>
      <label>Вторая грань<select disabled={!join||busy} value={b?.id??''} onChange={e=>{
        if(e.target.value===id)choose(peer);
        pair(items.find(s=>s.id===e.target.value)!.id);
      }}>{options}</select></label>
      {draft.edge&&<small data-surface-seam={draft.edge.gap}>Общая кромка · {draft.edge.a} и {draft.edge.b}.
        {' '}Зазор по контрольным точкам до {+draft.edge.gap.toPrecision(3)} мм.</small>}
      <small>{join?'Получится открытая оболочка из двух граней. Исходные параметры и привязки сохранятся.':
        'Грани станут независимыми. Параметры обеих и связанные кривые сохранятся.'}</small>
    </div>
    {(error||draft.error)&&<div role="alert">{error||draft.error}</div>}
    <footer><button type="button" disabled={busy} onClick={close}>Отмена</button>
      <button type="submit" disabled={busy||!draft.edge}>{join?'Сшить':'Расшить'}</button></footer>
  </form>;
}
