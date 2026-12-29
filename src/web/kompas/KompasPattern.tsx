import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {commitSourceObjects} from '../../application/CommitSourceObjects';
import {construct} from '../../contracts/construction';
import {objectsOf,type Collection} from '../../contracts/objects';
import type {V3} from '../../contracts/spatial';
import {selectionCenter,selectable,type BodySource} from '../fusion/FusionBodyAction';
import {patternCopies,coordinates,patterns,type CopyId} from './patternCopies';
import './kompas-pattern.css';

export function KompasPattern({context,id,close}:{context:BodySource;id:CopyId;close():void}){
  const {app,items,part}=context;
  const dialog=useRef<HTMLDialogElement>(null);
  const choices=items.filter(selectable);
  const samples=choices.filter((i):i is Collection=>!!i.children&&!!i.pattern);
  const sample=id==='part.pattern.sample',points=id==='part.pattern.points';
  const [chosen,setChosen]=useState(choices.find(c=>!sample||c!==samples[0])?.id);
  const [template,setTemplate]=useState(samples[0]?.id);
  const [text,change]=useState('');
  const [error,warn]=useState('');
  const [busy,wait]=useState(false);
  const [linked,link]=useState(true);
  const source=choices.find(c=>c.id===chosen);
  const seed=samples.find(c=>c.id===template);
  const reference=useMemo(()=>points&&source?selectionCenter(items,new Set([source.id])):undefined,[items,source,points]);
  const targets=useMemo(()=>points?part.constructions?.flatMap(c=>{
    if(c.hidden)return [];
    const ps=construct(c.tool,c.values).points;
    return ps?.length?[{name:c.name,positions:ps.map(p=>p.join('; ')).join('\n')}]:[];
  }):[],[part.constructions,points]);
  useLayoutEffect(()=>{
    const d=dialog.current!;
    d.showModal();
    return ()=>d.close();
  },[]);
  const valid=!!source&&(sample?!!seed&&seed!==source:(!points||!!reference)&&!!text.trim());
  const update=(s:string)=>{change(s);warn('');};
  async function submit(){
    if(!source||busy||!valid)return;
    warn('');wait(true);
    try{
      if(app.getDocument()!==part||objectsOf(part)!==items||app.getState().recompute.status!=='clean')
        throw Error('Деталь изменилась. Выберите объекты заново.');
      const anchor:V3=reference?[reference.x,reference.y,reference.z]:[0,0,0];
      const next=patternCopies(items,source,sample?seed!:coordinates(text),anchor,linked,points?'points':'table');
      if(!await commitSourceObjects(app,part,next))throw Error('Документ изменился. Откройте массив заново.');
      close();
    }catch(e){warn(e instanceof Error?e.message:'Не удалось построить массив.');}
    finally{wait(false);}
  }
  return <dialog ref={dialog} className="cad-inspection k-pattern" aria-label={patterns[id]}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header><strong>{patterns[id]}</strong><button type="button" disabled={busy} onClick={close} aria-label="Закрыть">×</button></header>
    <fieldset disabled={busy}>
      <label>Исходное тело
        <select value={chosen} onChange={e=>{setChosen(e.target.value);warn('');}}>
          {choices.map((c,i)=><option key={c.id} value={c.id}>{i+1}. {c.name}</option>)}
        </select>
      </label>
      {sample?<><label>Образец
        <select value={template} onChange={e=>{setTemplate(e.target.value);warn('');}}>
          {samples.map((s,i)=><option key={s.id} value={s.id}>{i+1}. {s.name}</option>)}
        </select>
      </label>
      {seed===source?<p>Для образца выберите другой массив.</p>:seed&&
        <p>{seed.pattern!.count} экземпляров. {linked?'Параметры размещения наследуются от образца.':'Параметры нового массива независимы от образца.'}</p>}</>:
      <>
        {points?<>{reference?<p>Центр габаритов ({[reference.x,reference.y,reference.z].map(x=>+x.toFixed(5)).join(' · ')}) мм</p>:
          <p>Не удалось определить габариты. Покажите тело или выберите другое.</p>}
          {targets?.map((t,i)=><button type="button" key={i} onClick={()=>update([text,t.positions].filter(Boolean).join('\n'))}>
            + {t.name}</button>)}</>:<label>Вставить CSV или TSV
          <input type="file" accept=".csv,.tsv,.txt" onChange={async e=>{
            const file=e.target.files?.[0];
            if(!file)return;
            if(file.size>65536){warn('Таблица должна быть меньше 64 КБ.');return;}
            try{update(await file.text());}catch{warn('Не удалось открыть таблицу.');}
          }}/>
        </label>}
        <label>{points?'Координаты центров копий':'Смещения копий'} X, Y, Z в мм
          <textarea value={text} placeholder={'40; 0; 0\n40; 30; 0'} rows={4} maxLength={65536}
            onChange={e=>update(e.target.value)} />
        </label>
        <p>По одной точке в строке. {linked?'Копии следуют за исходным телом.':'Каждая копия изменяется отдельно.'}</p>
      </>}
      <label className="k-pattern-link"><input type="checkbox" checked={linked}
        onChange={e=>{link(e.target.checked);warn('');}}/>{sample?'Связать с образцом':'Связанные копии'}</label>
      {error&&<p role="alert">{error}</p>}
      <nav><button type="button" onClick={close}>Отмена</button>
        <button type="button" disabled={!valid} onClick={submit}>{busy?'Построение…':'Создать массив'}</button>
      </nav>
    </fieldset>
  </dialog>;
}
